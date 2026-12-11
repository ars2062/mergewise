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

## ChatGPT and Claude subscriptions (experimental)

Choose **OpenAI** or **Anthropic** once, then use browser sign-in or an API key in the same form. An admin connects a subscription account inside mergewise; projects explicitly select that named connection. Background jobs use that account even when a different user triggers the review. Multiple named connections are supported, without automatic account rotation.

1. Add a provider and choose **OpenAI** or **Anthropic**. Select **Sign in with ChatGPT** or **Sign in with Claude** immediately; you do not need to save or fill in the other fields first. The provider's sign-in page opens in a new tab; use the sign-in link if your browser blocks it.
2. Sign in on the provider's site. Credentials are entered only there.
3. For ChatGPT, copy the **entire final address** beginning `http://localhost:1455/auth/callback`, including `code` and `state`. That page may fail to load when mergewise runs remotely; this is expected. Close other Codex login sessions first so they do not consume the response.
4. For Claude, copy the complete authorization code including its `#state` suffix, or the complete callback URL. Paste it into **Sign-in response** and select **Finish sign-in**. Attempts expire after ten minutes and belong to the admin who started them.
5. Enter a connection name and a model available to your subscription, then save once. Run **Test** to verify model access and tool calling before assigning the connection to a project.

OAuth authorizations are temporary until you save: no gateway appears in the list before then. Unsaved authorizations expire after 30 minutes and are removed when another sign-in starts; cancelling a pending sign-in removes it immediately. Select **Use an API key instead** to return to API settings without losing your name or model. Existing connections can switch authentication within the same service; switching clears the previous credentials and keeps project assignments.

The completion step works with Docker, Kubernetes and remote installations: no callback listener, exposed local port, provider password storage or separately deployed gateway is required. Reopen **Edit** to resume a pending sign-in, reconnect, or disconnect an account. Disconnecting prevents subsequent requests; a request already sent to the provider may finish.

Tokens and pending PKCE verifiers are encrypted in Postgres using `SECRET_KEY`. Access tokens refresh automatically, with refresh serialized per connection across workers. Restarting mergewise preserves the connection. A rejected token requires reconnecting; a failed reconnect keeps the previous credentials. Cancelling a sign-in does not disconnect an existing account. Local disconnect removes stored credentials; manage provider-side authorization separately if you also need to revoke access there.

Subscription runs consume the connected account's quota. Rate limits or unavailable models are reported as errors; mergewise never falls back to billed API access. Token counts are recorded, but monetary cost is shown as unknown. API keys, custom base URLs and token prices are not accepted for subscription connections.

These integrations use subscription OAuth and provider-specific inference endpoints. They are experimental compatibility integrations, not a guarantee of official third-party support. Provider changes or account restrictions can interrupt sign-in or inference; API-key providers remain independently available. Synthetic tests validate the protocol and review loop; release qualification also requires a real login, refresh and background review with each provider.

## Google Gemini

API key from Google AI Studio and the model (`gemini-2.5-pro`).

## Amazon Bedrock

Region (`eu-central-1`) and the model id. Either an API key, or leave it empty to use the AWS credentials of the environment mergewise runs in (instance role, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`).

## Choosing a model

Reviews make 5 to 30 tool calls and send the diff plus the files the model chooses to read. Strong coding models with reliable tool calling give the best findings. Per project you can cap the steps, the tokens and the time a run may use (**Project → Review**).
