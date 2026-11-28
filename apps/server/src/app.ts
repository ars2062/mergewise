import Fastify, { type FastifyServerOptions } from 'fastify';

import { healthRoute, type HealthRouteOptions } from './routes/health.route.js';

export type AppOptions = HealthRouteOptions & {
  logger?: FastifyServerOptions['logger'];
};

/**
 * Creates the Fastify instance with all routes registered. Does not start listening.
 */
export const buildApp = (options: AppOptions) => {
  const { db, logger = false } = options;
  const app = Fastify({ logger });
  app.register(healthRoute, { db });
  return app;
};
