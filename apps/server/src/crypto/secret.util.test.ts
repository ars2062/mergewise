import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { decryptSecret, encryptSecret } from './secret.util.js';

describe('secret encryption', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const first = encryptSecret('glpat-secret');
    expect(first).toMatch(/^v1\./);
    expect(first).not.toContain('glpat-secret');
    expect(encryptSecret('glpat-secret')).not.toBe(first);
    expect(decryptSecret(first)).toBe('glpat-secret');
  });

  it('rejects tampered ciphertext', () => {
    const parts = encryptSecret('secret').split('.');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    ciphertext[0] ^= 1;
    parts[3] = ciphertext.toString('base64url');
    expect(() => decryptSecret(parts.join('.'))).toThrow();
  });

  it('rejects a value encrypted with another key', () => {
    const encoded = encryptSecret('secret', randomBytes(32));
    expect(() => decryptSecret(encoded)).toThrow();
  });

  it('rejects malformed values', () => {
    expect(() => decryptSecret('plain-text')).toThrow(
      'Unsupported secret format',
    );
  });
});
