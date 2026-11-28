import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { DataSource } from 'typeorm';
import { ZodError } from 'zod';

import { registerAuth } from './auth/index.js';
import { authRoute } from './routes/auth.route.js';
import { healthRoute } from './routes/health.route.js';
import { usersRoute } from './routes/users.route.js';

export type AppOptions = {
  dataSource: DataSource;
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
  const { dataSource, logger = false, trustProxy = false, webDir } = options;
  const app = Fastify({ logger, trustProxy });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply
        .code(400)
        .send({ message: 'Invalid request', issues: error.issues });
    }
    return reply.send(error);
  });

  app.register(rateLimit, { global: false });
  registerAuth(app, dataSource);

  app.register(healthRoute, { dataSource });
  app.register(authRoute, { dataSource });
  app.register(usersRoute, { dataSource });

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
