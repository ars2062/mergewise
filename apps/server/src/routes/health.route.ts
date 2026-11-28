import type { FastifyInstance } from 'fastify';

export type HealthRouteOptions = {
  db: { query: (sql: string) => Promise<unknown> };
};

/**
 * Registers `GET /healthz`, which answers 200 when the database responds and 503 otherwise.
 */
export const healthRoute = async (
  app: FastifyInstance,
  options: HealthRouteOptions,
) => {
  app.get('/healthz', async (request, reply) => {
    try {
      await options.db.query('SELECT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.error(error, 'health check failed');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });
};
