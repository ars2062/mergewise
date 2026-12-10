import {
  createAiProviderBodySchema,
  updateAiProviderBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import {
  createLanguageModel,
  testLanguageModel,
  toAiProviderDto,
} from '../ai/index.js';
import { requireRole } from '../auth/index.js';
import { isUniqueViolation } from '../db/db.util.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';

export type AiProvidersRouteOptions = {
  dataSource: DataSource;
};

const paramsSchema = z.object({ id: z.uuid() });

const NAME_TAKEN = { message: 'A provider with that name already exists' };
const NOT_FOUND = { message: 'Provider not found' };

/**
 * Registers AI provider management under `/api/ai-providers`: maintainers list (to pick one
 * for a project), admins change and test.
 */
export const aiProvidersRoute = async (
  app: FastifyInstance,
  options: AiProvidersRouteOptions,
) => {
  const providers = options.dataSource.getRepository(AiProvider);

  const admin = { preHandler: requireRole('admin') };

  app.get(
    '/api/ai-providers',
    { preHandler: requireRole('maintainer') },
    async () => {
      const list = await providers.find({ order: { createdAt: 'ASC' } });
      return list.map(toAiProviderDto);
    },
  );

  app.post('/api/ai-providers', admin, async (request, reply) => {
    const body = createAiProviderBodySchema.parse(request.body);
    try {
      const provider = await providers.save(providers.create(body));
      return reply.code(201).send(toAiProviderDto(provider));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(NAME_TAKEN);
    }
  });

  app.patch('/api/ai-providers/:id', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const body = updateAiProviderBodySchema.parse(request.body);
    const provider = await providers.findOneBy({ id });
    if (!provider) return reply.code(404).send(NOT_FOUND);
    const merged = createAiProviderBodySchema.safeParse({
      ...provider,
      ...body,
    });
    if (!merged.success) throw merged.error;
    try {
      if (Object.keys(body).length) await providers.update(id, body);
      return toAiProviderDto(await providers.findOneByOrFail({ id }));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(NAME_TAKEN);
    }
  });

  app.delete('/api/ai-providers/:id', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const result = await providers.delete({ id });
    if (!result.affected) return reply.code(404).send(NOT_FOUND);
    return reply.code(204).send();
  });

  app.post('/api/ai-providers/:id/test', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const provider = await providers.findOneBy({ id });
    if (!provider) return reply.code(404).send(NOT_FOUND);
    return testLanguageModel(createLanguageModel(provider));
  });
};
