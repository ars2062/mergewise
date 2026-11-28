import { createUserBodySchema, updateUserBodySchema } from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import {
  currentUser,
  endOtherSessions,
  hashPassword,
  requireRole,
  toUserDto,
} from '../auth/index.js';
import { User } from '../db/entities/user.entity.js';

export type UsersRouteOptions = {
  dataSource: DataSource;
};

const paramsSchema = z.object({ id: z.uuid() });

const UNIQUE_VIOLATION = '23505';

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === UNIQUE_VIOLATION;

/**
 * Registers admin-only user management under `/api/users`.
 */
export const usersRoute = async (
  app: FastifyInstance,
  options: UsersRouteOptions,
) => {
  const { dataSource } = options;
  const users = dataSource.getRepository(User);

  app.addHook('preHandler', requireRole('admin'));

  app.get('/api/users', async () => {
    const list = await users.find({ order: { createdAt: 'ASC' } });
    return list.map(toUserDto);
  });

  app.post('/api/users', async (request, reply) => {
    const body = createUserBodySchema.parse(request.body);
    try {
      const user = await users.save(
        users.create({
          email: body.email,
          name: body.name,
          role: body.role,
          passwordHash: await hashPassword(body.password),
        }),
      );
      return reply.code(201).send(toUserDto(user));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send({ message: 'That email is already used' });
    }
  });

  app.patch('/api/users/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const body = updateUserBodySchema.parse(request.body);
    const user = await users.findOneBy({ id });
    if (!user) return reply.code(404).send({ message: 'User not found' });

    const isDemotingAdmin =
      user.role === 'admin' && body.role && body.role !== 'admin';
    if (isDemotingAdmin && (await users.countBy({ role: 'admin' })) === 1) {
      return reply.code(409).send({ message: 'Keep at least one admin' });
    }

    if (body.name) user.name = body.name;
    if (body.role) user.role = body.role;
    if (body.password) user.passwordHash = await hashPassword(body.password);
    await users.save(user);
    if (body.password) await endOtherSessions(dataSource, request, user.id);
    return toUserDto(user);
  });

  app.delete('/api/users/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    if (id === currentUser(request).id) {
      return reply.code(409).send({ message: "You can't delete yourself" });
    }
    const result = await users.delete({ id });
    if (!result.affected) {
      return reply.code(404).send({ message: 'User not found' });
    }
    return reply.code(204).send();
  });
};
