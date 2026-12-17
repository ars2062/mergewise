import { createHash } from 'node:crypto';

import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { redactSecrets } from '../agent/model-input.util.js';
import { env } from '../env.js';

export const digest = (text: string) =>
  createHash('sha256').update(text).digest('hex');
export const modelKey = () =>
  digest(JSON.stringify([env.EMBEDDING_URL, env.EMBEDDING_MODEL]));
export const configured = () => !!(env.EMBEDDING_URL && env.EMBEDDING_MODEL);
export const hasVector = async (db: DataSource) =>
  configured() &&
  (
    await db.query<{ ok: boolean }[]>(
      "SELECT EXISTS(SELECT FROM pg_extension WHERE extname='vector') AS ok",
    )
  )[0]!.ok;

const result = z.object({
  data: z.array(
    z.object({
      index: z.number().int(),
      embedding: z.array(z.number()).min(1).max(16000),
    }),
  ),
});
export const embed = async (input: string[]) => {
  if (!env.EMBEDDING_URL || !env.EMBEDDING_MODEL)
    throw new Error('Missing embedding configuration');
  const response = await fetch(env.EMBEDDING_URL, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json',
      ...(env.EMBEDDING_API_KEY
        ? { Authorization: 'Bearer ' + env.EMBEDDING_API_KEY }
        : {}),
    },
    body: JSON.stringify({
      model: env.EMBEDDING_MODEL,
      input: input.map(redactSecrets),
    }),
  });
  if (!response.ok) throw new Error('Embedding request failed');
  const { data } = result.parse(await response.json());
  data.sort((a, b) => a.index - b.index);
  if (
    data.length !== input.length ||
    data.some(
      (item, i) =>
        item.index !== i ||
        item.embedding.length !== data[0]?.embedding.length ||
        !item.embedding.some(Boolean),
    )
  )
    throw new Error('Invalid embeddings');
  return data.map((item) => item.embedding);
};
