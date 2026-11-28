import { randomUUID } from 'node:crypto';

import {
  loginBodySchema,
  setupBodySchema,
  type SetupStatusDto,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';

import {
  currentUser,
  endSession,
  hashPassword,
  requireRole,
  startSession,
  toUserDto,
  verifyPassword,
} from '../auth/index.js';
import { User } from '../db/entities/user.entity.js';

export type AuthRouteOptions = {
  dataSource: DataSource;
};

const RATE_LIMIT = { rateLimit: { max: 10, timeWindow: '1 minute' } };

/**
 * Registers first-run setup (`/api/setup`) and session routes (`/api/auth/*`).
 */
export const authRoute = async (
  app: FastifyInstance,
  options: AuthRouteOptions,
) => {
  const { dataSource } = options;
  const users = dataSource.getRepository(User);
  const dummyHash = hashPassword(randomUUID());

  app.get('/api/setup', async (): Promise<SetupStatusDto> => ({
    needsSetup: (await users.count()) === 0,
  }));

  app.post('/api/setup', { config: RATE_LIMIT }, async (request, reply) => {
    const body = setupBodySchema.parse(request.body);
    const passwordHash = await hashPassword(body.password);
    const admin = await dataSource.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('mergewise.setup'))",
      );
      if ((await manager.count(User)) > 0) return null;
      return manager.save(
        manager.create(User, {
          email: body.email,
          name: body.name,
          passwordHash,
          role: 'admin',
        }),
      );
    });
    if (!admin) {
      return reply.code(409).send({ message: 'Setup is already done' });
    }
    await startSession(dataSource, request, reply, admin.id);
    return toUserDto(admin);
  });

  app.post(
    '/api/auth/login',
    { config: RATE_LIMIT },
    async (request, reply) => {
      const body = loginBodySchema.parse(request.body);
      const user = await users.findOneBy({ email: body.email });
      const isValid = await verifyPassword(
        body.password,
        user?.passwordHash ?? (await dummyHash),
      );
      if (!user || !isValid) {
        return reply.code(401).send({ message: 'Wrong email or password' });
      }
      await startSession(dataSource, request, reply, user.id);
      return toUserDto(user);
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    await endSession(dataSource, request, reply);
    return reply.code(204).send();
  });

  app.get(
    '/api/auth/me',
    { preHandler: requireRole('viewer') },
    async (request) => toUserDto(currentUser(request)),
  );
};
