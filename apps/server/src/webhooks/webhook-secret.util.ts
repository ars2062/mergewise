import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const hash = (secret: string) => createHash('sha256').update(secret).digest();

/**
 * Generates a webhook secret.
 * @returns The secret to hand to GitLab once, and the hash to store.
 */
export const createWebhookSecret = () => {
  const secret = randomBytes(32).toString('base64url');
  return { secret, hash: hash(secret).toString('hex') };
};

/**
 * Compares a received `X-Gitlab-Token` with a stored hash in constant time.
 */
export const matchesWebhookSecret = (token: unknown, storedHash: string) =>
  typeof token === 'string' &&
  timingSafeEqual(hash(token), Buffer.from(storedHash, 'hex'));
