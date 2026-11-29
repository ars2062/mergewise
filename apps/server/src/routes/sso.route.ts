import type { LoginProviderDto } from '@mergewise/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { startSession } from '../auth/session.service.js';
import {
  finishSso,
  openSsoState,
  safeReturnTo,
  sealSsoState,
  SsoError,
  startSso,
} from '../auth/sso.service.js';
import { resolveSsoUser } from '../auth/sso-user.service.js';
import { AuthProvider } from '../db/entities/auth-provider.entity.js';
import { publicUrl } from '../http/public-url.util.js';

export type SsoRouteOptions = {
  dataSource: DataSource;
};

const STATE_COOKIE = 'mergewise_sso';
const STATE_COOKIE_PATH = '/api/auth/sso';

const slugParamsSchema = z.object({ slug: z.string().max(40) });
const startQuerySchema = z.object({ returnTo: z.string().max(500).optional() });

/** Where the provider sends people back to; register it with the provider. */
export const ssoCallbackUrl = (request: FastifyRequest, slug: string) =>
  `${publicUrl(request)}/api/auth/sso/${slug}/callback`;

const failToLogin = (reply: FastifyReply, message: string) =>
  reply.redirect(`/login?error=${encodeURIComponent(message)}`);

/**
 * Registers single sign-on: the public provider list for the login page, and the redirect and
 * callback of the authorization-code flow.
 */
export const ssoRoute = async (
  app: FastifyInstance,
  options: SsoRouteOptions,
) => {
  const { dataSource } = options;
  const providers = dataSource.getRepository(AuthProvider);

  app.get('/api/auth/providers', async (): Promise<LoginProviderDto[]> => {
    const list = await providers.find({
      where: { isEnabled: true },
      order: { name: 'ASC' },
    });
    return list.map((provider) => ({
      slug: provider.slug,
      name: provider.name,
      kind: provider.kind,
    }));
  });

  app.get('/api/auth/sso/:slug/start', async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const { returnTo } = startQuerySchema.parse(request.query);
    const provider = await providers.findOneBy({ slug, isEnabled: true });
    if (!provider)
      return failToLogin(reply, 'That sign-in option is not available.');
    try {
      const started = await startSso(provider, ssoCallbackUrl(request, slug));
      reply.setCookie(
        STATE_COOKIE,
        sealSsoState({
          slug,
          state: started.state,
          verifier: started.verifier,
          nonce: started.nonce,
          returnTo: safeReturnTo(returnTo),
        }),
        {
          path: STATE_COOKIE_PATH,
          httpOnly: true,
          sameSite: 'lax',
          secure: request.protocol === 'https',
          maxAge: 600,
        },
      );
      return reply.redirect(started.url);
    } catch (error) {
      request.log.error({ error, slug }, 'could not start sign-in');
      return failToLogin(reply, `Could not reach ${provider.name}.`);
    }
  });

  app.get('/api/auth/sso/:slug/callback', async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const provider = await providers.findOneBy({ slug, isEnabled: true });
    const saved = openSsoState(request.cookies[STATE_COOKIE], slug);
    reply.clearCookie(STATE_COOKIE, { path: STATE_COOKIE_PATH });
    if (!provider)
      return failToLogin(reply, 'That sign-in option is not available.');
    if (!saved) return failToLogin(reply, 'The sign-in expired. Try again.');

    try {
      const callbackUrl = new URL(request.url, publicUrl(request));
      const profile = await finishSso(
        provider,
        ssoCallbackUrl(request, slug),
        callbackUrl,
        saved,
      );
      const user = await resolveSsoUser(dataSource, provider, profile);
      await startSession(dataSource, request, reply, user.id);
      return reply.redirect(saved.returnTo);
    } catch (error) {
      if (error instanceof SsoError) return failToLogin(reply, error.message);
      request.log.error({ error, slug }, 'sign-in failed');
      return failToLogin(reply, `Signing in with ${provider.name} failed.`);
    }
  });
};
