import {
  createScmConnectionBodySchema,
  type ScmConnectionDto,
  updateScmConnectionBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { requireRole } from '../auth/index.js';
import { isForeignKeyViolation, isUniqueViolation } from '../db/db.util.js';
import { ScmConnection } from '../db/entities/scm-connection.entity.js';
import { checkScmConnection, createScmProvider } from '../scm/index.js';

export type ScmConnectionsRouteOptions = {
  dataSource: DataSource;
};

const paramsSchema = z.object({ id: z.uuid() });

const NAME_TAKEN = { message: 'A connection with that name already exists' };
const NOT_FOUND = { message: 'Connection not found' };

const toDto = (connection: ScmConnection): ScmConnectionDto => ({
  id: connection.id,
  name: connection.name,
  kind: connection.kind,
  baseUrl: connection.baseUrl,
  botUsername: connection.botUsername,
  createdAt: connection.createdAt.toISOString(),
});

/**
 * Registers SCM connection management under `/api/scm-connections`: maintainers list (to connect
 * projects), admins change and test. A connection with projects can't be deleted.
 */
export const scmConnectionsRoute = async (
  app: FastifyInstance,
  options: ScmConnectionsRouteOptions,
) => {
  const connections = options.dataSource.getRepository(ScmConnection);

  const admin = { preHandler: requireRole('admin') };

  app.get(
    '/api/scm-connections',
    { preHandler: requireRole('maintainer') },
    async () => {
      const list = await connections.find({ order: { createdAt: 'ASC' } });
      return list.map(toDto);
    },
  );

  app.post('/api/scm-connections', admin, async (request, reply) => {
    const body = createScmConnectionBodySchema.parse(request.body);
    try {
      const connection = await connections.save(connections.create(body));
      return reply.code(201).send(toDto(connection));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(NAME_TAKEN);
    }
  });

  app.patch('/api/scm-connections/:id', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const body = updateScmConnectionBodySchema.parse(request.body);
    const connection = await connections.findOneBy({ id });
    if (!connection) return reply.code(404).send(NOT_FOUND);
    const isIdentityStale = Boolean(body.token || body.baseUrl);
    connections.merge(connection, body);
    if (isIdentityStale) {
      connection.botUserId = null;
      connection.botUsername = null;
    }
    try {
      return toDto(await connections.save(connection));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(NAME_TAKEN);
    }
  });

  app.delete('/api/scm-connections/:id', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    try {
      const result = await connections.delete({ id });
      if (!result.affected) return reply.code(404).send(NOT_FOUND);
    } catch (error) {
      if (!isForeignKeyViolation(error)) throw error;
      return reply
        .code(409)
        .send({ message: 'Disconnect the projects that use it first' });
    }
    return reply.code(204).send();
  });

  app.post('/api/scm-connections/:id/test', admin, async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const connection = await connections.findOneBy({ id });
    if (!connection) return reply.code(404).send(NOT_FOUND);
    const { userId, ...result } = await checkScmConnection(
      createScmProvider(connection),
    );
    if (userId !== undefined) {
      connection.botUserId = userId;
      connection.botUsername = result.username ?? null;
      await connections.save(connection);
    }
    return result;
  });
};
