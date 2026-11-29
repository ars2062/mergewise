import type { FastifyRequest } from 'fastify';

import { env } from '../env.js';

/**
 * Base URL people and code hosts reach this server on: `PUBLIC_URL`, or the origin of the
 * request (honours `X-Forwarded-*` when `TRUST_PROXY` is on). No trailing slash.
 */
export const publicUrl = (request: FastifyRequest) =>
  (env.PUBLIC_URL ?? `${request.protocol}://${request.host}`).replace(
    /\/+$/,
    '',
  );
