import type { AiProviderDto } from '@mergewise/shared';

import type { AiProvider } from '../db/entities/ai-provider.entity.js';

export const toAiProviderDto = (provider: AiProvider): AiProviderDto => ({
  id: provider.id,
  name: provider.name,
  kind: provider.kind,
  model: provider.model,
  baseUrl: provider.baseUrl,
  region: provider.region,
  hasApiKey: provider.apiKey !== null,
  connectionStatus: provider.connectionStatus,
  accountLabel: provider.accountLabel,
  inputPricePerMillion: provider.inputPricePerMillion,
  outputPricePerMillion: provider.outputPricePerMillion,
  createdAt: provider.createdAt.toISOString(),
});
