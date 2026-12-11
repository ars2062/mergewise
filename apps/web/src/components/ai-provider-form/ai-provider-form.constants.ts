import { type AiProviderKind, isSubscriptionProvider } from '@mergewise/shared';

type KindInfo = {
  label: string;
  modelLabel: string;
  modelPlaceholder: string;
  baseUrlPlaceholder?: string;
  isBaseUrlShown: boolean;
};

export const AI_PROVIDER_KIND_INFO: Record<AiProviderKind, KindInfo> = {
  'openai-compatible': {
    label: 'OpenAI-compatible (LiteLLM, vLLM, Ollama, OpenRouter)',
    modelLabel: 'Model',
    modelPlaceholder: 'gpt-4.1',
    baseUrlPlaceholder: 'http://litellm:4000/v1',
    isBaseUrlShown: true,
  },
  'openai-subscription': {
    label: 'OpenAI',
    modelLabel: 'Codex model',
    modelPlaceholder: 'Enter a model available to your Codex subscription',
    isBaseUrlShown: false,
  },
  'anthropic-subscription': {
    label: 'Anthropic',
    modelLabel: 'Claude model',
    modelPlaceholder: 'Enter a model available to your Claude subscription',
    isBaseUrlShown: false,
  },
  openai: {
    label: 'OpenAI',
    modelLabel: 'Model',
    modelPlaceholder: 'gpt-4.1',
    baseUrlPlaceholder: 'Leave empty for api.openai.com',
    isBaseUrlShown: true,
  },
  azure: {
    label: 'Azure OpenAI',
    modelLabel: 'Deployment name',
    modelPlaceholder: 'gpt-4-1-review',
    baseUrlPlaceholder: 'https://<resource>.openai.azure.com/openai',
    isBaseUrlShown: true,
  },
  anthropic: {
    label: 'Anthropic',
    modelLabel: 'Model',
    modelPlaceholder: 'claude-sonnet-5-5',
    baseUrlPlaceholder: 'Leave empty for api.anthropic.com',
    isBaseUrlShown: true,
  },
  google: {
    label: 'Google Gemini',
    modelLabel: 'Model',
    modelPlaceholder: 'gemini-2.5-pro',
    isBaseUrlShown: false,
  },
  bedrock: {
    label: 'Amazon Bedrock',
    modelLabel: 'Model ID',
    modelPlaceholder: 'anthropic.claude-sonnet-4-20250514-v1:0',
    isBaseUrlShown: false,
  },
};

export const AI_PROVIDER_KIND_OPTIONS = Object.entries(AI_PROVIDER_KIND_INFO)
  .filter(([kind]) => !isSubscriptionProvider(kind as AiProviderKind))
  .map(([value, info]) => ({ value, label: info.label }));
