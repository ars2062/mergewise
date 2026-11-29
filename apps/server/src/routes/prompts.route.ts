import {
  findUnknownVariables,
  hasRole,
  previewPromptBodySchema,
  PROMPT_SCOPES,
  PROMPT_VARIABLE_NAMES,
  type PromptEditorDto,
  promptKindSchema,
  type PromptPreviewDto,
  type PromptVersionDto,
  savePromptBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import { type DataSource, IsNull } from 'typeorm';
import { z } from 'zod';

import { currentUser, requireRole } from '../auth/index.js';
import { Project } from '../db/entities/project.entity.js';
import { PromptTemplate } from '../db/entities/prompt-template.entity.js';
import {
  DEFAULT_PROMPTS,
  findCurrentPrompt,
  renderPrompt,
} from '../prompts/prompt.service.js';
import { createScmProvider } from '../scm/index.js';

export type PromptsRouteOptions = {
  dataSource: DataSource;
};

const kindParamsSchema = z.object({ kind: promptKindSchema });
const projectQuerySchema = z.object({ projectId: z.uuid().optional() });
const historyQuerySchema = z.object({
  scope: z.enum(PROMPT_SCOPES),
  projectId: z.uuid().optional(),
});

const toVersionDto = (row: PromptTemplate): PromptVersionDto => ({
  id: row.id,
  version: row.version,
  mode: row.mode,
  body: row.body,
  authorName: row.author?.name ?? null,
  createdAt: row.createdAt.toISOString(),
});

/**
 * Registers `/api/prompts`: read the default and overrides, save a new version, list history
 * and preview against a real MR. Global prompts are changed by admins, project prompts by
 * maintainers.
 */
export const promptsRoute = async (
  app: FastifyInstance,
  options: PromptsRouteOptions,
) => {
  const { dataSource } = options;
  const templates = dataSource.getRepository(PromptTemplate);
  const projects = dataSource.getRepository(Project);

  app.get(
    '/api/prompts/:kind',
    { preHandler: requireRole('viewer') },
    async (request): Promise<PromptEditorDto> => {
      const { kind } = kindParamsSchema.parse(request.params);
      const { projectId } = projectQuerySchema.parse(request.query);
      const [global, project] = await Promise.all([
        findCurrentPrompt(dataSource, kind, 'global', null),
        projectId
          ? findCurrentPrompt(dataSource, kind, 'project', projectId)
          : null,
      ]);
      return {
        kind,
        defaultBody: DEFAULT_PROMPTS[kind],
        global: global && toVersionDto(global),
        project: project && toVersionDto(project),
      };
    },
  );

  app.get(
    '/api/prompts/:kind/history',
    { preHandler: requireRole('viewer') },
    async (request) => {
      const { kind } = kindParamsSchema.parse(request.params);
      const { scope, projectId } = historyQuerySchema.parse(request.query);
      const rows = await templates.find({
        where: {
          kind,
          scope,
          projectId: scope === 'project' ? projectId : IsNull(),
        },
        order: { version: 'DESC' },
        relations: { author: true },
        take: 50,
      });
      return rows.map(toVersionDto);
    },
  );

  app.put(
    '/api/prompts',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const body = savePromptBodySchema.parse(request.body);
      const user = currentUser(request);
      if (body.scope === 'global' && !hasRole(user.role, 'admin')) {
        return reply
          .code(403)
          .send({ message: 'Only admins can change global prompts' });
      }
      if (
        body.projectId &&
        !(await projects.existsBy({ id: body.projectId }))
      ) {
        return reply.code(404).send({ message: 'Project not found' });
      }
      const unknown = findUnknownVariables(
        body.body ?? '',
        PROMPT_VARIABLE_NAMES,
      );
      if (unknown.length > 0) {
        return reply.code(400).send({
          message: `Unknown variables: ${unknown.map((name) => `{{${name}}}`).join(', ')}`,
        });
      }
      const projectId = body.projectId ?? null;
      const current = await findCurrentPrompt(
        dataSource,
        body.kind,
        body.scope,
        projectId,
      );
      const saved = await templates.save(
        templates.create({
          kind: body.kind,
          scope: body.scope,
          projectId,
          mode: body.mode,
          body: body.body,
          version: (current?.version ?? 0) + 1,
          authorId: user.id,
        }),
      );
      saved.author = user;
      return toVersionDto(saved);
    },
  );

  app.post(
    '/api/prompts/preview',
    { preHandler: requireRole('maintainer') },
    async (request, reply): Promise<PromptPreviewDto | undefined> => {
      const body = previewPromptBodySchema.parse(request.body);
      const project = await projects.findOne({
        where: { id: body.projectId },
        relations: { scmConnection: true },
      });
      if (!project)
        return reply.code(404).send({ message: 'Project not found' });
      const scm = createScmProvider(project.scmConnection);
      const mr = await scm.getMergeRequest({
        projectId: project.externalId,
        iid: body.mrIid,
      });
      const { prompt, sources } = await renderPrompt({
        dataSource,
        scm,
        project,
        mr,
        kind: body.kind,
        draft: body.draft,
      });
      return { prompt, sources };
    },
  );
};
