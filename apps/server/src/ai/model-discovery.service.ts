import type { DiscoverModelsBody, DiscoverModelsDto } from '@mergewise/shared';
import { z } from 'zod';

const defaults = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  'openai-compatible': '',
};

const modelPage = z.object({
  data: z.array(z.object({ id: z.string() })),
  has_more: z.boolean().optional(),
  last_id: z.string().nullish(),
});

const googlePage = z.object({
  models: z
    .array(
      z.object({
        name: z.string(),
        supportedGenerationMethods: z.array(z.string()).optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

export const discoverModels = async (
  options: DiscoverModelsBody,
): Promise<DiscoverModelsDto> => {
  const { kind, baseUrl, apiKey } = options;
  const url = new URL(baseUrl ?? defaults[kind]);
  url.pathname = url.pathname.replace(/\/+$/, '') + '/models';
  const headers: Record<string, string> = {};
  if (kind === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01';
    if (apiKey) headers['x-api-key'] = apiKey;
  } else if (kind === 'google') {
    if (apiKey) headers['x-goog-api-key'] = apiKey;
  } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const ids = new Set<string>();
  const signal = AbortSignal.timeout(10000);
  const cursors = new Set<string>();
  for (;;) {
    const response = await fetch(url.href, {
      headers,
      signal,
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Model listing failed');
    const data: unknown = await response.json();
    let cursor: string | undefined;
    if (kind === 'google') {
      const page = googlePage.parse(data);
      for (const model of page.models) {
        if (model.supportedGenerationMethods?.includes('generateContent'))
          ids.add(model.name.replace(/^models\//, ''));
      }
      cursor = page.nextPageToken;
    } else {
      const page = modelPage.parse(data);
      for (const model of page.data) ids.add(model.id);
      if (page.has_more) cursor = page.last_id ?? page.data.at(-1)?.id;
    }
    if (!cursor) break;
    if (cursors.has(cursor) || cursors.size >= 100)
      throw new Error('Invalid model pagination');
    cursors.add(cursor);
    url.searchParams.set(
      kind === 'google'
        ? 'pageToken'
        : kind === 'anthropic'
          ? 'after_id'
          : 'after',
      cursor,
    );
  }
  return {
    models: [...ids].filter((id) => id.trim() && id.length <= 200).sort(),
  };
};
