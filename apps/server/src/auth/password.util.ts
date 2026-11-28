import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const toBase64 = (buffer: Buffer) =>
  buffer.toString('base64').replace(/=+$/, '');

/**
 * Hashes a password with argon2id (OWASP parameters).
 * @returns A PHC string: `$argon2id$v=19$m=…,t=…,p=…$<salt>$<hash>`.
 */
export const hashPassword = async (password: string) => {
  const nonce = randomBytes(16);
  const tag = await argon2Async('argon2id', {
    message: password,
    nonce,
    ...PARAMS,
  });
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${toBase64(nonce)}$${toBase64(tag)}`;
};

/**
 * Checks a password against a PHC string from {@link hashPassword}, in constant time.
 * @returns `false` for a wrong password or a malformed hash.
 */
export const verifyPassword = async (password: string, encoded: string) => {
  const match = PHC_PATTERN.exec(encoded);
  if (!match) return false;
  const [, memory, passes, parallelism, salt, hash] = match;
  const expected = Buffer.from(hash, 'base64');
  const actual = await argon2Async('argon2id', {
    message: password,
    nonce: Buffer.from(salt, 'base64'),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
};
