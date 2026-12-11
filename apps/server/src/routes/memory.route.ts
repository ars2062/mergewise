import {
  createMemoryBodySchema,
  deleteMemoryBodySchema,
  MEMORY_STATUSES,
  memoryActionBodySchema,
  type MemoryRevisionDto,
  updateMemoryBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { currentUser, requireRole } from '../auth/index.js';
import { Finding } from '../db/entities/finding.entity.js';
import { MemoryRevision } from '../db/entities/memory-revision.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';
import {
  changeMemory,
  createMemory,
  MemoryError,
  toMemoryDto,
} from '../memory/index.js';

const projectParams = z.object({ projectId: z.uuid() });
const entryParams = projectParams.extend({ id: z.uuid() });
const listQuery = z.object({
  status: z.enum(MEMORY_STATUSES).default('active'),
  offset: z.coerce.number().int().min(0).default(0),
});

export const memoryRoute = async (
  app: FastifyInstance,
  options: { dataSource: DataSource },
) => {
  const { dataSource } = options;
  const entries = dataSource.getRepository(ProjectMemory);
  app.addHook('preHandler', requireRole('viewer'));
  app.addHook('preHandler', async (request) => {
    const { projectId } = projectParams.parse(request.params);
    if (!(await dataSource.getRepository(Project).existsBy({ id: projectId })))
      throw new MemoryError(404, 'Project not found');
  });

  app.get('/api/projects/:projectId/memory', async (request) => {
    const { projectId } = projectParams.parse(request.params);
    const { status, offset } = listQuery.parse(request.query);
    const [items, total] = await entries.findAndCount({
      where: { projectId, status },
      order: { updatedAt: 'DESC', id: 'ASC' },
      skip: offset,
      take: 50,
    });
    return { items: items.map(toMemoryDto), total };
  });

  app.post(
    '/api/projects/:projectId/memory',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const { projectId } = projectParams.parse(request.params);
      const body = createMemoryBodySchema.parse(request.body);
      let source;
      if (body.findingId) {
        const finding = await dataSource.getRepository(Finding).findOne({
          where: {
            id: body.findingId,
            state: 'rejected',
            review: { projectId },
          },
          relations: { review: true },
        });
        if (!finding)
          throw new MemoryError(
            404,
            'Rejected finding not found in this project',
          );
        const review = finding.review;
        source = {
          reviewId: review.id,
          mrIid: review.mrIid,
          mrWebUrl: review.mrWebUrl,
          headSha: review.headSha,
          findingId: finding.id,
        };
      }
      return reply.code(201).send(
        await createMemory({
          dataSource,
          projectId,
          content: body,
          actorId: currentUser(request).id,
          source,
        }),
      );
    },
  );

  app.get('/api/projects/:projectId/memory/:id', async (request) => {
    const params = entryParams.parse(request.params);
    const entry = await entries.findOneBy(params);
    if (!entry) throw new MemoryError(404, 'Memory not found');
    return toMemoryDto(entry);
  });

  app.get(
    '/api/projects/:projectId/memory/:id/revisions',
    async (request): Promise<MemoryRevisionDto[]> => {
      const params = entryParams.parse(request.params);
      if (!(await entries.existsBy(params)))
        throw new MemoryError(404, 'Memory not found');
      const revisions = await dataSource
        .getRepository(MemoryRevision)
        .find({ where: { memoryId: params.id }, order: { revision: 'DESC' } });
      return revisions.map((item) => ({
        revision: item.revision,
        title: item.title,
        explanation: item.explanation,
        paths: item.paths,
        actorId: item.actorId,
        createdAt: item.createdAt.toISOString(),
      }));
    },
  );

  app.patch(
    '/api/projects/:projectId/memory/:id',
    { preHandler: requireRole('maintainer') },
    async (request) => {
      const params = entryParams.parse(request.params);
      const body = updateMemoryBodySchema.parse(request.body);
      return changeMemory({
        dataSource,
        ...params,
        revision: body.revision,
        content: body,
        actorId: currentUser(request).id,
      });
    },
  );
  app.post(
    '/api/projects/:projectId/memory/:id/actions',
    { preHandler: requireRole('maintainer') },
    async (request) => {
      const params = entryParams.parse(request.params);
      const body = memoryActionBodySchema.parse(request.body);
      return changeMemory({
        dataSource,
        ...params,
        ...body,
        actorId: currentUser(request).id,
      });
    },
  );
  app.delete(
    '/api/projects/:projectId/memory/:id',
    { preHandler: requireRole('maintainer') },
    async (request, reply) => {
      const params = entryParams.parse(request.params);
      const body = deleteMemoryBodySchema.parse(request.body);
      await changeMemory({
        dataSource,
        ...params,
        ...body,
        action: 'delete',
        actorId: currentUser(request).id,
      });
      return reply.code(204).send();
    },
  );
};
