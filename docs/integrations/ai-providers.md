# AI providers

Add providers under **Settings → AI providers**; each project picks one. The **Test** button sends one request that must answer with a tool call. Reviews depend on tool calling, so a model that fails the test won't review well.

Set **input and output prices** (USD per million tokens) to see cost per run and per project on the dashboard. Leave them empty for local models.

## OpenAI-compatible (LiteLLM, vLLM, Ollama, OpenRouter)

| Field    | Example                                                                            |
| -------- | ---------------------------------------------------------------------------------- |
| Base URL | `http://litellm:4000/v1`, `http://ollama:11434/v1`, `https://openrouter.ai/api/v1` |
| Model    | the model name the server expects (`gpt-4.1`, `qwen2.5-coder:32b`)                 |
| API key  | optional; LiteLLM virtual keys and OpenRouter keys go here                         |

For Ollama and vLLM, choose a model with tool support and a context window large enough for diffs (32k tokens or more).

## OpenAI

API key, model (`gpt-4.1`, `o4-mini`). Base URL only for a proxy.

## Azure OpenAI

| Field           | Example                                      |
| --------------- | -------------------------------------------- |
| Base URL        | `https://<resource>.openai.azure.com/openai` |
| Deployment name | the deployment, not the model name           |
| API key         | the resource key                             |

## Anthropic

API key and model (`claude-sonnet-5-5`, `claude-opus-5-5`). Base URL only for a proxy.

## Google Gemini

API key from Google AI Studio and the model (`gemini-2.5-pro`).

## Amazon Bedrock

Region (`eu-central-1`) and the model id. Either an API key, or leave it empty to use the AWS credentials of the environment mergewise runs in (instance role, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`).

## Choosing a model

Reviews make 5 to 30 tool calls and send the diff plus the files the model chooses to read. Strong coding models with reliable tool calling give the best findings. Per project you can cap the steps, the tokens and the time a run may use (**Project → Review**).
