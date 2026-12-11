import {
  completeSubscriptionLoginBodySchema,
  startSubscriptionDraftBodySchema,
  subscriptionAttemptBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import {
  cancelSubscriptionLogin,
  completeSubscriptionDraft,
  completeSubscriptionLogin,
  discardSubscriptionDraft,
  disconnectSubscription,
  inspectSubscriptionLogin,
  startSubscriptionDraft,
  startSubscriptionLogin,
  SubscriptionAuthError,
  toAiProviderDto,
} from '../ai/index.js';
import { currentUser, requireRole } from '../auth/index.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';

const paramsSchema = z.object({ id: z.uuid() });

export const subscriptionAuthRoute = async (
  app: FastifyInstance,
  options: { dataSource: DataSource },
) => {
  const { dataSource } = options;
  app.addHook('preHandler', requireRole('admin'));
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof SubscriptionAuthError)
      return reply.code(error.statusCode).send({ message: error.message });
    if (
      error instanceof Error &&
      'statusCode' in error &&
      error.statusCode === 429
    )
      return reply.code(429).send({
        message: 'Too many subscription sign-in attempts. Try again shortly.',
      });
    if (error instanceof z.ZodError)
      return reply
        .code(400)
        .send({ message: 'Invalid subscription sign-in request' });
    return reply.code(500).send({ message: 'Subscription sign-in failed' });
  });
  app.post(
    '/api/subscription-logins',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const { kind } = startSubscriptionDraftBodySchema.parse(request.body);
      return startSubscriptionDraft(dataSource, kind, currentUser(request).id);
    },
  );
  app.post('/api/subscription-logins/:id/complete', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    const body = completeSubscriptionLoginBodySchema.parse(request.body);
    return completeSubscriptionDraft(
      dataSource,
      id,
      currentUser(request).id,
      body.attemptId,
      body.response,
    );
  });
  app.delete('/api/subscription-logins/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    await discardSubscriptionDraft(dataSource, id, currentUser(request).id);
    return reply.code(204).send();
  });
  app.post(
    '/api/ai-providers/:id/subscription/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const { id } = paramsSchema.parse(request.params);
      return startSubscriptionLogin(dataSource, id, currentUser(request).id);
    },
  );
  app.get('/api/ai-providers/:id/subscription/login', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    return inspectSubscriptionLogin(dataSource, id, currentUser(request).id);
  });
  app.post('/api/ai-providers/:id/subscription/complete', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    const body = completeSubscriptionLoginBodySchema.parse(request.body);
    await completeSubscriptionLogin(
      dataSource,
      id,
      currentUser(request).id,
      body.attemptId,
      body.response,
    );
    return toAiProviderDto(
      await dataSource.getRepository(AiProvider).findOneByOrFail({ id }),
    );
  });
  app.post(
    '/api/ai-providers/:id/subscription/cancel',
    async (request, reply) => {
      const { id } = paramsSchema.parse(request.params);
      const body = subscriptionAttemptBodySchema.parse(request.body);
      await cancelSubscriptionLogin(
        dataSource,
        id,
        currentUser(request).id,
        body.attemptId,
      );
      return reply.code(204).send();
    },
  );
  app.post(
    '/api/ai-providers/:id/subscription/disconnect',
    async (request, reply) => {
      const { id } = paramsSchema.parse(request.params);
      await disconnectSubscription(dataSource, id);
      return reply.code(204).send();
    },
  );
};
