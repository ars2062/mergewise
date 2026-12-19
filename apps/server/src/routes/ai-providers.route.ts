import {
  aiProviderFamily,
  createAiProviderBodySchema,
  discoverModelsBodySchema,
  isSubscriptionProvider,
  updateAiProviderBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import {
  consumeSubscriptionDraft,
  createLanguageModel,
  discoverModels,
  SubscriptionAuthError,
  testLanguageModel,
  toAiProviderDto,
} from '../ai/index.js';
import { currentUser, requireRole } from '../auth/index.js';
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

  app.post('/api/ai-providers/models', admin, async (request, reply) => {
    const body = discoverModelsBodySchema.parse(request.body);
    if (!body.apiKey && body.providerId) {
      const saved = await providers.findOneBy({ id: body.providerId });
      if (!saved) return reply.code(404).send(NOT_FOUND);
      if (saved.kind !== body.kind || saved.baseUrl !== body.baseUrl)
        return reply.code(400).send({
          message: 'Provider settings changed. Enter the API key again.',
        });
      body.apiKey = saved.apiKey;
    }
    if (!body.apiKey && body.kind !== 'openai-compatible')
      return reply.code(400).send({ message: 'API key required' });
    try {
      return await discoverModels(body);
    } catch {
      return reply
        .code(502)
        .send({ message: 'Could not list models. Enter a model manually.' });
    }
  });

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
      const { subscriptionLoginId, ...settings } = body;
      const provider = await options.dataSource.transaction(async (manager) => {
        const credentials = subscriptionLoginId
          ? await consumeSubscriptionDraft(
              manager,
              subscriptionLoginId,
              currentUser(request).id,
              settings.kind,
            )
          : {};
        return manager
          .getRepository(AiProvider)
          .save(
            manager
              .getRepository(AiProvider)
              .create({ ...settings, ...credentials }),
          );
      });
      return reply.code(201).send(toAiProviderDto(provider));
    } catch (error) {
      if (error instanceof SubscriptionAuthError)
        return reply.code(error.statusCode).send({ message: error.message });
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(NAME_TAKEN);
    }
  });

  app.patch('/api/ai-providers/:id', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const body = updateAiProviderBodySchema.parse(request.body);
    try {
      const provider = await options.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(AiProvider);
        const existing = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!existing) return null;
        const { subscriptionLoginId, ...settings } = body;
        const kind = settings.kind ?? existing.kind;
        if (aiProviderFamily(kind) !== aiProviderFamily(existing.kind))
          throw new SubscriptionAuthError(
            'Create a separate connection for a different provider.',
          );
        const isSwitching = kind !== existing.kind;
        if (
          !isSwitching &&
          existing.apiKey &&
          settings.apiKey === undefined &&
          settings.baseUrl !== undefined &&
          settings.baseUrl !== existing.baseUrl
        )
          throw new SubscriptionAuthError(
            'Re-enter the API key for the new base URL.',
          );
        const cleared = isSwitching
          ? {
              apiKey: null,
              baseUrl: null,
              region: null,
              inputPricePerMillion: null,
              outputPricePerMillion: null,
              subscriptionCredentials: null,
              subscriptionPending: null,
              accountLabel: null,
              connectionStatus: 'disconnected' as const,
            }
          : {};
        if (isSwitching && isSubscriptionProvider(kind) && !subscriptionLoginId)
          throw new SubscriptionAuthError(
            'Complete OAuth sign-in before switching to a subscription.',
          );
        const merged = createAiProviderBodySchema.parse({
          ...existing,
          ...cleared,
          ...settings,
          subscriptionLoginId,
        });
        const { subscriptionLoginId: _loginId, ...validated } = merged;
        const credentials = subscriptionLoginId
          ? await consumeSubscriptionDraft(
              manager,
              subscriptionLoginId,
              currentUser(request).id,
              kind,
            )
          : {};
        return repo.save(repo.merge(existing, cleared, validated, credentials));
      });
      if (!provider) return reply.code(404).send(NOT_FOUND);
      return toAiProviderDto(provider);
    } catch (error) {
      if (error instanceof SubscriptionAuthError)
        return reply.code(error.statusCode).send({ message: error.message });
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
