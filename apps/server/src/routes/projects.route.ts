import {
  connectProjectBodySchema,
  projectConfigSchema,
  type ProjectDto,
  type ScmProjectDto,
  updateProjectBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { recordAudit } from '../audit/audit.service.js';
import { currentUser, requireRole } from '../auth/index.js';
import { isUniqueViolation } from '../db/db.util.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { ScmConnection } from '../db/entities/scm-connection.entity.js';
import { publicUrl } from '../http/public-url.util.js';
import { createScmProvider, ScmError } from '../scm/index.js';
import { createWebhookSecret } from '../webhooks/webhook-secret.util.js';

export type ProjectsRouteOptions = {
  dataSource: DataSource;
};

const idParamsSchema = z.object({ id: z.uuid() });
const searchQuerySchema = z.object({
  search: z.string().trim().max(200).default(''),
});

const NOT_FOUND = { message: 'Project not found' };

const webhookUrl = (request: FastifyRequest, projectId: string) =>
  `${publicUrl(request)}/webhooks/gitlab/${projectId}`;

const toDto = (request: FastifyRequest, project: Project): ProjectDto => ({
  id: project.id,
  pathWithNamespace: project.pathWithNamespace,
  webUrl: project.webUrl,
  scmConnection: {
    id: project.scmConnection.id,
    name: project.scmConnection.name,
  },
  aiProvider: project.aiProvider
    ? { id: project.aiProvider.id, name: project.aiProvider.name }
    : null,
  deliveryMode: project.deliveryMode,
  isEnabled: project.isEnabled,
  config: projectConfigSchema.parse(project.config),
  webhookUrl: webhookUrl(request, project.id),
  createdAt: project.createdAt.toISOString(),
});

const RELATIONS = { scmConnection: true, aiProvider: true } as const;

/**
 * Registers `/api/projects` (connect, list, update, disconnect) and the GitLab project search
 * used by the connect flow. Viewers read; maintainers change.
 */
export const projectsRoute = async (
  app: FastifyInstance,
  options: ProjectsRouteOptions,
) => {
  const { dataSource } = options;
  const projects = dataSource.getRepository(Project);
  const connections = dataSource.getRepository(ScmConnection);
  const providers = dataSource.getRepository(AiProvider);

  const findProject = (id: string) =>
    projects.findOne({ where: { id }, relations: RELATIONS });

  const assertProviderExists = async (
    aiProviderId: string | null | undefined,
  ) => !aiProviderId || (await providers.existsBy({ id: aiProviderId }));

  app.get(
    '/api/projects',
    { preHandler: requireRole('viewer') },
    async (request) => {
      const list = await projects.find({
        relations: RELATIONS,
        order: { pathWithNamespace: 'ASC' },
      });
      return list.map((project) => toDto(request, project));
    },
  );

  app.get(
    '/api/projects/:id',
    { preHandler: requireRole('viewer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const project = await findProject(id);
      if (!project) return reply.code(404).send(NOT_FOUND);
      return toDto(request, project);
    },
  );

  app.get(
    '/api/scm-connections/:id/projects',
    { preHandler: requireRole('maintainer') },
    async (request, reply): Promise<ScmProjectDto[] | undefined> => {
      const { id } = idParamsSchema.parse(request.params);
      const { search } = searchQuerySchema.parse(request.query);
      const connection = await connections.findOneBy({ id });
      if (!connection) {
        return reply.code(404).send({ message: 'Connection not found' });
      }
      const [found, connected] = await Promise.all([
        createScmProvider(connection).searchProjects(search),
        projects.find({
          where: { scmConnectionId: id },
          select: { externalId: true },
        }),
      ]);
      const connectedIds = new Set(connected.map((p) => p.externalId));
      return found.map((project) => ({
        externalId: project.id,
        pathWithNamespace: project.pathWithNamespace,
        webUrl: project.webUrl,
        isConnected: connectedIds.has(project.id),
      }));
    },
  );

  app.post(
    '/api/projects',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const body = connectProjectBodySchema.parse(request.body);
      const connection = await connections.findOneBy({
        id: body.scmConnectionId,
      });
      if (!connection) {
        return reply.code(400).send({ message: 'Connection not found' });
      }
      if (!(await assertProviderExists(body.aiProviderId))) {
        return reply.code(400).send({ message: 'AI provider not found' });
      }

      const scm = createScmProvider(connection);
      const remote = await scm.getProject(body.externalId);
      const { secret, hash } = createWebhookSecret();
      let project: Project;
      try {
        project = await projects.save(
          projects.create({
            scmConnectionId: connection.id,
            aiProviderId: body.aiProviderId,
            externalId: remote.id,
            pathWithNamespace: remote.pathWithNamespace,
            webUrl: remote.webUrl,
            deliveryMode: body.deliveryMode,
            webhookSecretHash: hash,
          }),
        );
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        return reply.code(409).send({
          message: `${remote.pathWithNamespace} is already connected`,
        });
      }

      try {
        project.hookId = await scm.createProjectHook(remote.id, {
          url: webhookUrl(request, project.id),
          token: secret,
        });
      } catch (error) {
        await projects.delete({ id: project.id });
        throw error;
      }
      await projects.save(project);
      return reply
        .code(201)
        .send(toDto(request, (await findProject(project.id))!));
    },
  );

  app.patch(
    '/api/projects/:id',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const body = updateProjectBodySchema.parse(request.body);
      const project = await projects.findOneBy({ id });
      if (!project) return reply.code(404).send(NOT_FOUND);
      if (!(await assertProviderExists(body.aiProviderId))) {
        return reply.code(400).send({ message: 'AI provider not found' });
      }
      if (body.aiProviderId !== undefined) {
        project.aiProviderId = body.aiProviderId;
      }
      if (body.deliveryMode) project.deliveryMode = body.deliveryMode;
      if (body.isEnabled !== undefined) project.isEnabled = body.isEnabled;
      await dataSource.transaction(async (manager) => {
        const locked = await manager.findOneOrFail(Project, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        const oldMemoryEnabled = projectConfigSchema.parse(
          locked.config,
        ).memoryEnabled;
        project.config = { ...locked.config, ...body.config };
        await manager.getRepository(Project).save(project);
        if (
          body.config?.semanticEnabled !== undefined ||
          body.config?.indexCode !== undefined
        ) {
          if (
            body.config.indexCode === false ||
            body.config.semanticEnabled === false
          )
            await manager.query(
              'UPDATE knowledge_sync SET generation=gen_random_uuid(),sha=null,done=0,total=0 WHERE project=$1',
              [id],
            );
          if (body.config.indexCode === false)
            await manager.query(
              'DELETE FROM knowledge_chunks WHERE project=$1 AND path IS NOT NULL',
              [id],
            );
          await recordAudit(manager, {
            actorId: currentUser(request).id,
            action: 'knowledge.configure',
            target: id,
            details: {
              semanticEnabled: project.config.semanticEnabled,
              indexCode: project.config.indexCode,
            },
          });
        }
        if (
          body.config?.memoryEnabled !== undefined &&
          body.config.memoryEnabled !== oldMemoryEnabled
        ) {
          await recordAudit(manager, {
            actorId: currentUser(request).id,
            action: 'memory.configure',
            target: id,
            details: { memoryEnabled: body.config.memoryEnabled },
          });
        }
      });
      return toDto(request, (await findProject(id))!);
    },
  );

  app.delete(
    '/api/projects/:id',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { id } = idParamsSchema.parse(request.params);
      const project = await projects.findOne({
        where: { id },
        relations: { scmConnection: true },
      });
      if (!project) return reply.code(404).send(NOT_FOUND);
      if (project.hookId) {
        await createScmProvider(project.scmConnection)
          .deleteProjectHook(project.externalId, project.hookId)
          .catch((error: unknown) => {
            if (error instanceof ScmError && error.status === 404) return;
            request.log.warn(
              { error, projectId: id },
              'could not remove the GitLab webhook; remove it by hand',
            );
          });
      }
      await projects.delete({ id });
      return reply.code(204).send();
    },
  );
};
