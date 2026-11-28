import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import type { ValueTransformer } from 'typeorm';

import { env } from '../env.js';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

/**
 * Encrypts a secret with AES-256-GCM.
 * @returns `v1.<iv>.<auth tag>.<ciphertext>`, base64url parts.
 */
export const encryptSecret = (plaintext: string, key = env.SECRET_KEY) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) =>
      typeof part === 'string' ? part : part.toString('base64url'),
    )
    .join('.');
};

/**
 * Decrypts a value from {@link encryptSecret}.
 * @throws When the value is malformed, was tampered with, or was encrypted with another key.
 */
export const decryptSecret = (encoded: string, key = env.SECRET_KEY) => {
  const [version, iv, tag, ciphertext] = encoded.split('.');
  if (version !== VERSION || !iv || !tag || ciphertext === undefined) {
    throw new Error('Unsupported secret format');
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
};

/**
 * TypeORM transformer that stores a column encrypted with `SECRET_KEY` and exposes it as plaintext.
 */
export const encryptedColumn: ValueTransformer = {
  to: (value: string | null | undefined) =>
    value == null ? value : encryptSecret(value),
  from: (value: string | null) =>
    value === null ? null : decryptSecret(value),
};
