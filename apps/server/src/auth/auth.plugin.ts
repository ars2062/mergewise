import cookie from '@fastify/cookie';
import { hasRole, type Role } from '@mergewise/shared';
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  preHandlerAsyncHookHandler,
} from 'fastify';
import type { DataSource } from 'typeorm';

import type { User } from '../db/entities/user.entity.js';
import { findSessionUser, SESSION_COOKIE } from './session.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Adds cookie parsing, CSRF protection and `request.user` to every `/api/*` route.
 *
 * CSRF: state-changing API requests must carry an `X-Requested-With` header. Browsers
 * can't add custom headers cross-origin without a CORS preflight, which this server never allows.
 */
export const registerAuth = (app: FastifyInstance, dataSource: DataSource) => {
  app.register(cookie);
  app.decorateRequest('user', null);
  app.addHook('preHandler', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    if (
      !SAFE_METHODS.has(request.method) &&
      !request.headers['x-requested-with']
    ) {
      return reply
        .code(403)
        .send({ message: 'Missing X-Requested-With header' });
    }
    const token = request.cookies[SESSION_COOKIE];
    if (token) request.user = await findSessionUser(dataSource, token);
  });
};

/**
 * Route `preHandler` that answers 401 without a session and 403 below `role`.
 */
export const requireRole =
  (role: Role): preHandlerAsyncHookHandler =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user) {
      return reply.code(401).send({ message: 'Not signed in' });
    }
    if (!hasRole(request.user.role, role)) {
      return reply.code(403).send({ message: 'Forbidden' });
    }
  };

/**
 * Returns the signed-in user.
 * @throws When called on a route without {@link requireRole}.
 */
export const currentUser = (request: FastifyRequest) => {
  if (!request.user) throw new Error('currentUser called without requireRole');
  return request.user;
};
