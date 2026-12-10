import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createAzure } from '@ai-sdk/azure';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { AiProviderTestResultDto } from '@mergewise/shared';
import { generateText, type LanguageModel, tool } from 'ai';
import { z } from 'zod';

import { dataSource } from '../db/data-source.js';
import type { AiProvider } from '../db/entities/ai-provider.entity.js';
import { createSubscriptionModel } from './subscription-model.service.js';

const TEST_TIMEOUT_MS = 30_000;

/**
 * Builds the AI SDK model for a stored provider.
 * @throws When a required setting (base URL, region) is missing.
 */
export const createLanguageModel = (provider: AiProvider): LanguageModel => {
  const apiKey = provider.apiKey ?? undefined;
  const baseURL = provider.baseUrl ?? undefined;
  switch (provider.kind) {
    case 'openai-subscription':
    case 'anthropic-subscription':
      return createSubscriptionModel(provider, dataSource);
    case 'openai-compatible':
      if (!baseURL) throw new Error('Base URL is required');
      return createOpenAICompatible({
        name: 'openai-compatible',
        baseURL,
        apiKey,
      })(provider.model);
    case 'openai':
      return createOpenAI({ apiKey, baseURL })(provider.model);
    case 'azure':
      return createAzure({ apiKey, baseURL })(provider.model);
    case 'anthropic':
      return createAnthropic({ apiKey, baseURL })(provider.model);
    case 'google':
      return createGoogleGenerativeAI({ apiKey, baseURL })(provider.model);
    case 'bedrock':
      return createAmazonBedrock({
        apiKey,
        region: provider.region ?? undefined,
      })(provider.model);
  }
};

/**
 * Sends one short request with `toolChoice: 'required'`; the AI SDK rejects an answer without a tool call,
 * so a model that can't call tools fails the test.
 */
export const testLanguageModel = async (
  model: LanguageModel,
): Promise<AiProviderTestResultDto> => {
  const startedAt = performance.now();
  const latencyMs = () => Math.round(performance.now() - startedAt);
  try {
    await generateText({
      model,
      prompt: 'Call the report_status tool with status "ok". Do nothing else.',
      tools: {
        report_status: tool({
          description: 'Reports that the model is reachable.',
          inputSchema: z.object({ status: z.literal('ok') }),
        }),
      },
      toolChoice: 'required',
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(TEST_TIMEOUT_MS),
    });
    return { ok: true, latencyMs: latencyMs() };
  } catch (error) {
    return {
      ok: false,
      latencyMs: latencyMs(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
