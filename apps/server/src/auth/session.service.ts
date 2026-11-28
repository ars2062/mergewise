import { createHash, randomBytes } from 'node:crypto';

import type { FastifyReply, FastifyRequest } from 'fastify';
import { type DataSource, MoreThan, Not } from 'typeorm';

import { Session } from '../db/entities/session.entity.js';

export const SESSION_COOKIE = 'mergewise_session';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/**
 * Creates a session for the user and sets the session cookie on the reply.
 */
export const startSession = async (
  dataSource: DataSource,
  request: FastifyRequest,
  reply: FastifyReply,
  userId: string,
) => {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await dataSource
    .getRepository(Session)
    .insert({ tokenHash: hashToken(token), userId, expiresAt });
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.protocol === 'https',
    expires: expiresAt,
  });
};

/**
 * Finds the user behind a session token.
 * @returns The user, or `null` when the session is unknown or expired.
 */
export const findSessionUser = async (
  dataSource: DataSource,
  token: string,
) => {
  const session = await dataSource.getRepository(Session).findOne({
    where: { tokenHash: hashToken(token), expiresAt: MoreThan(new Date()) },
    relations: { user: true },
  });
  return session?.user ?? null;
};

/**
 * Deletes the session behind the request's cookie and clears the cookie.
 */
export const endSession = async (
  dataSource: DataSource,
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  const token = request.cookies[SESSION_COOKIE];
  if (token) {
    await dataSource
      .getRepository(Session)
      .delete({ tokenHash: hashToken(token) });
  }
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
};

/**
 * Deletes every session of a user except the one making the request.
 */
export const endOtherSessions = async (
  dataSource: DataSource,
  request: FastifyRequest,
  userId: string,
) => {
  const token = request.cookies[SESSION_COOKIE];
  await dataSource.getRepository(Session).delete({
    userId,
    ...(token && { tokenHash: Not(hashToken(token)) }),
  });
};
