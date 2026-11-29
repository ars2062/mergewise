import {
  type AuthProviderDto,
  createAuthProviderBodySchema,
  updateAuthProviderBodySchema,
} from '@mergewise/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { recordAudit } from '../audit/audit.service.js';
import { currentUser, requireRole } from '../auth/index.js';
import { isUniqueViolation } from '../db/db.util.js';
import { AuthProvider } from '../db/entities/auth-provider.entity.js';
import { ssoCallbackUrl } from './sso.route.js';

export type AuthProvidersRouteOptions = {
  dataSource: DataSource;
};

const idParamsSchema = z.object({ id: z.uuid() });

const SLUG_TAKEN = { message: 'Another sign-in option uses that slug' };
const NOT_FOUND = { message: 'Sign-in option not found' };

const toDto = (
  request: FastifyRequest,
  provider: AuthProvider,
): AuthProviderDto => ({
  id: provider.id,
  kind: provider.kind,
  name: provider.name,
  slug: provider.slug,
  issuerUrl: provider.issuerUrl,
  clientId: provider.clientId,
  hasClientSecret: Boolean(provider.clientSecret),
  defaultRole: provider.defaultRole,
  allowSignup: provider.allowSignup,
  allowedEmailDomains: provider.allowedEmailDomains,
  isEnabled: provider.isEnabled,
  callbackUrl: ssoCallbackUrl(request, provider.slug),
  createdAt: provider.createdAt.toISOString(),
});

/**
 * Registers admin-only management of sign-on providers under `/api/auth-providers`. Changes are
 * audited; client secrets are stored encrypted and never returned.
 */
export const authProvidersRoute = async (
  app: FastifyInstance,
  options: AuthProvidersRouteOptions,
) => {
  const { dataSource } = options;
  const providers = dataSource.getRepository(AuthProvider);

  const audit = (request: FastifyRequest, action: string, target: string) =>
    recordAudit(dataSource, {
      actorId: currentUser(request).id,
      action,
      target,
    });

  app.addHook('preHandler', requireRole('admin'));

  app.get('/api/auth-providers', async (request) => {
    const list = await providers.find({ order: { name: 'ASC' } });
    return list.map((provider) => toDto(request, provider));
  });

  app.post('/api/auth-providers', async (request, reply) => {
    const body = createAuthProviderBodySchema.parse(request.body);
    try {
      const provider = await providers.save(providers.create(body));
      await audit(request, 'auth-provider.create', provider.slug);
      return reply.code(201).send(toDto(request, provider));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return reply.code(409).send(SLUG_TAKEN);
    }
  });

  app.patch('/api/auth-providers/:id', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const body = updateAuthProviderBodySchema.parse(request.body);
    const provider = await providers.findOneBy({ id });
    if (!provider) return reply.code(404).send(NOT_FOUND);
    if (provider.kind === 'oidc' && body.issuerUrl === null) {
      return reply.code(400).send({ message: 'OIDC needs the issuer URL' });
    }
    const saved = await providers.save(providers.merge(provider, body));
    await audit(request, 'auth-provider.change', saved.slug);
    return toDto(request, saved);
  });

  app.delete('/api/auth-providers/:id', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const provider = await providers.findOneBy({ id });
    if (!provider) return reply.code(404).send(NOT_FOUND);
    await providers.delete({ id });
    await audit(request, 'auth-provider.delete', provider.slug);
    return reply.code(204).send();
  });
};
