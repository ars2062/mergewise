import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { DataSource } from 'typeorm';
import { ZodError } from 'zod';

import { registerAuth } from './auth/index.js';
import type { JobQueue } from './queue/boss.js';
import { aiProvidersRoute } from './routes/ai-providers.route.js';
import { authRoute } from './routes/auth.route.js';
import { authProvidersRoute } from './routes/auth-providers.route.js';
import { dashboardRoute } from './routes/dashboard.route.js';
import { healthRoute } from './routes/health.route.js';
import { inboxRoute } from './routes/inbox.route.js';
import { memoryRoute } from './routes/memory.route.js';
import { pluginsRoute } from './routes/plugins.route.js';
import { projectsRoute } from './routes/projects.route.js';
import { promptsRoute } from './routes/prompts.route.js';
import { reviewsRoute } from './routes/reviews.route.js';
import { scmConnectionsRoute } from './routes/scm-connections.route.js';
import { ssoRoute } from './routes/sso.route.js';
import { subscriptionAuthRoute } from './routes/subscription-auth.route.js';
import { usersRoute } from './routes/users.route.js';
import { gitlabWebhookRoute } from './routes/webhooks/gitlab.route.js';
import { ScmError } from './scm/index.js';

export type AppOptions = {
  dataSource: DataSource;
  queue: JobQueue;
  logger?: FastifyServerOptions['logger'];
  trustProxy?: boolean;
  /** Directory with the built web app. Omit to serve the API only. */
  webDir?: string;
};

const API_PREFIXES = ['/api/', '/webhooks/', '/healthz'];

/**
 * Creates the Fastify instance with all routes registered. Does not start listening.
 */
export const buildApp = (options: AppOptions) => {
  const {
    dataSource,
    queue,
    logger = false,
    trustProxy = false,
    webDir,
  } = options;
  const app = Fastify({ logger, trustProxy });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      const message = error.issues
        .map(
          (issue) => `${issue.path.join('.') || 'request'}: ${issue.message}`,
        )
        .join('; ');
      return reply.code(400).send({ message, issues: error.issues });
    }
    if (error instanceof ScmError) {
      request.log.warn(error, 'code host request failed');
      return reply.code(502).send({ message: error.message });
    }
    return reply.send(error);
  });

  app.register(rateLimit, { global: false });
  registerAuth(app, dataSource);

  app.register(healthRoute, { dataSource });
  app.register(authRoute, { dataSource });
  app.register(ssoRoute, { dataSource });
  app.register(authProvidersRoute, { dataSource });
  app.register(usersRoute, { dataSource });
  app.register(aiProvidersRoute, { dataSource });
  app.register(subscriptionAuthRoute, { dataSource });
  app.register(scmConnectionsRoute, { dataSource });
  app.register(projectsRoute, { dataSource });
  app.register(memoryRoute, { dataSource });
  app.register(promptsRoute, { dataSource });
  app.register(inboxRoute, { dataSource });
  app.register(pluginsRoute, { dataSource });
  app.register(reviewsRoute, { dataSource, queue });
  app.register(dashboardRoute, { dataSource });
  app.register(gitlabWebhookRoute, { dataSource, queue });

  if (webDir) {
    app.register(fastifyStatic, { root: webDir });
    app.setNotFoundHandler((request, reply) => {
      const isApi = API_PREFIXES.some((prefix) =>
        request.url.startsWith(prefix),
      );
      if (isApi || request.method !== 'GET') {
        return reply.code(404).send({ message: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
};
