import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { type LanguageModel, wrapLanguageModel } from 'ai';
import type { DataSource } from 'typeorm';

import type { AiProvider } from '../db/entities/ai-provider.entity.js';
import {
  getSubscriptionCredentials,
  invalidateSubscription,
  SubscriptionAuthError,
} from './subscription-auth.service.js';

const CODEX_URL = 'https://chatgpt.com/backend-api/codex/responses';
const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';

/** Codex requires SSE even when the caller uses AI SDK's non-streaming generation. */
export const collectCodexResponse = async (response: Response) => {
  if (!response.body)
    throw new Error('The subscription service returned an empty response');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) pending += value;
      if (pending.length > 32 * 1024 * 1024)
        throw new Error('Subscription response exceeded the size limit');
      let newline: number;
      while (
        (newline = pending.indexOf('\n')) >= 0 ||
        (done && pending.length > 0)
      ) {
        const line =
          newline >= 0 ? pending.slice(0, newline).trimEnd() : pending;
        pending = newline >= 0 ? pending.slice(newline + 1) : '';
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data);
        if (event.type === 'response.completed')
          return new Response(JSON.stringify(event.response), {
            headers: { 'Content-Type': 'application/json' },
          });
        if (
          event.type === 'response.failed' ||
          event.type === 'response.incomplete' ||
          event.type === 'error'
        )
          throw new Error(
            'The subscription request failed or was interrupted. Check the model and subscription quota.',
          );
      }
      if (done)
        throw new Error('The subscription stream ended before completion');
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
};

/** Uses official wire formats while keeping Mergewise's own tool loop and budgets. */
export const createSubscriptionModel = (
  provider: AiProvider,
  dataSource: DataSource,
): LanguageModel => {
  const kind = provider.kind;
  if (kind !== 'openai-subscription' && kind !== 'anthropic-subscription')
    throw new Error('Expected a subscription provider');
  const subscriptionFetch: typeof fetch = async (_input, init) => {
    const signal = init?.signal ?? undefined;
    const credentials = await getSubscriptionCredentials(
      dataSource,
      provider.id,
      kind,
      signal,
    );
    signal?.throwIfAborted();
    const headers = new Headers(init?.headers);
    headers.delete('x-api-key');
    headers.set('Authorization', `Bearer ${credentials.accessToken}`);
    const body = JSON.parse(String(init?.body));
    let requestedStream = false;
    if (kind === 'openai-subscription') {
      requestedStream = body.stream === true;
      body.stream = true;
      body.store = false;
      body.instructions ??= '';
      for (const field of [
        'max_output_tokens',
        'temperature',
        'top_p',
        'frequency_penalty',
        'presence_penalty',
        'truncation',
      ])
        delete body[field];
      if (Array.isArray(body.input))
        for (const item of body.input) {
          if (item.role === 'system') item.role = 'developer';
          delete item.id;
        }
      headers.set('ChatGPT-Account-ID', credentials.accountId ?? '');
    } else {
      const betas = new Set(
        (headers.get('anthropic-beta') ?? '').split(',').filter(Boolean),
      );
      betas.add('oauth-2025-04-20');
      betas.add('claude-code-20250219');
      headers.set('anthropic-beta', [...betas].join(','));
    }
    let response: Response;
    try {
      response = await fetch(
        kind === 'openai-subscription' ? CODEX_URL : CLAUDE_URL,
        {
          ...init,
          headers,
          body: JSON.stringify(body),
          redirect: 'error',
        },
      );
    } catch {
      signal?.throwIfAborted();
      throw new Error('Could not reach the subscription service. Try again.');
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401)
        await invalidateSubscription(
          dataSource,
          provider.id,
          credentials.accessToken,
        );
      const message =
        response.status === 401
          ? 'Subscription authorization expired. Reconnect this account.'
          : response.status === 403
            ? 'This subscription does not permit the requested model or operation.'
            : response.status === 429
              ? 'Subscription quota or rate limit reached. Try again after the limit resets.'
              : response.status === 400 || response.status === 404
                ? 'The subscription service rejected this model or request.'
                : 'The subscription service is temporarily unavailable.';
      throw new SubscriptionAuthError(message, response.status);
    }
    return kind === 'openai-subscription' && !requestedStream
      ? collectCodexResponse(response)
      : response;
  };
  return kind === 'openai-subscription'
    ? wrapLanguageModel({
        model: createOpenAI({
          apiKey: 'subscription',
          baseURL: 'https://chatgpt.com/backend-api/codex',
          fetch: subscriptionFetch,
        }).responses(provider.model),
        middleware: {
          transformParams: async ({ params }) => ({
            ...params,
            providerOptions: {
              ...params.providerOptions,
              openai: { ...params.providerOptions?.openai, store: false },
            },
          }),
        },
      })
    : createAnthropic({ apiKey: 'subscription', fetch: subscriptionFetch })(
        provider.model,
      );
};
