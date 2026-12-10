import { generateText, streamText, tool } from 'ai';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';

import { type AgentStepRecord, runAgent } from '../agent/agent.service.js';
import { dataSource } from '../db/data-source.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';
import { resetDatabase } from '../test/db.util.js';
import {
  collectCodexResponse,
  createSubscriptionModel,
} from './subscription-model.service.js';

const sse = (events: unknown[]) =>
  new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
const codexResponse = (name = 'report_status', input = '{"status":"ok"}') => ({
  id: 'resp_1',
  model: 'test-model',
  created_at: 1,
  status: 'completed',
  output: [
    {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name,
      arguments: input,
      status: 'completed',
    },
  ],
  usage: { input_tokens: 10, output_tokens: 2 },
});
const claudeResponse = (
  name = 'report_status',
  input = { status: 'ok' } as object,
) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'test-model',
  content: [{ type: 'tool_use', id: 'call_1', name, input }],
  stop_reason: 'tool_use',
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 2 },
});
const tools = {
  report_status: tool({
    description: 'Report completion',
    inputSchema: z.object({ status: z.literal('ok') }),
  }),
};

describe('subscription model adapters', () => {
  beforeAll(async () => {
    await resetDatabase();
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await dataSource.destroy();
  });
  const provider = async (
    kind: 'openai-subscription' | 'anthropic-subscription',
  ) => {
    const repo = dataSource.getRepository(AiProvider);
    return repo.save(
      repo.create({
        name: crypto.randomUUID(),
        kind,
        model: 'test-model',
        baseUrl: null,
        apiKey: null,
        connectionStatus: 'connected',
        subscriptionCredentials: JSON.stringify({
          accessToken: 'access-secret',
          refreshToken: 'refresh-secret',
          expiresAt: Date.now() + 3600_000,
          accountId: 'account-1',
        }),
      }),
    );
  };

  it.each(['openai-subscription', 'anthropic-subscription'] as const)(
    'runs the existing tool loop with %s and keeps stateless history',
    async (kind) => {
      const row = await provider(kind);
      const requests: {
        url: string;
        headers: Headers;
        body: Record<string, unknown>;
      }[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url, init) => {
          requests.push({
            url,
            headers: new Headers(init.headers),
            body: JSON.parse(init.body),
          });
          const name = requests.length === 1 ? 'read_context' : 'report_status';
          const input = name === 'read_context' ? '{}' : '{"status":"ok"}';
          return kind === 'openai-subscription'
            ? sse([
                {
                  type: 'response.completed',
                  response: codexResponse(name, input),
                },
              ])
            : Response.json(claudeResponse(name, JSON.parse(input)));
        }),
      );
      const trace: AgentStepRecord[] = [];
      const result = await runAgent({
        model: createSubscriptionModel(row, dataSource),
        system: 'Review the code',
        prompt: 'Read context then report status',
        tools: {
          read_context: tool({
            description: 'Read context',
            inputSchema: z.object({}),
            execute: async () => ({ context: 'safe context' }),
          }),
          report_status: tool({
            ...tools.report_status,
            execute: async () => ({ done: true }),
          }),
        },
        budget: { maxSteps: 3, maxTotalTokens: 100, timeoutMs: 2000 },
        stopTools: ['report_status'],
        onStep: async (records) => {
          trace.push(...records);
        },
      });
      expect(result.steps).toBe(2);
      expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 4 });
      expect(trace.map((record) => record.toolName)).toEqual([
        'read_context',
        'report_status',
      ]);
      expect(requests).toHaveLength(2);
      for (const request of requests) {
        expect(request.headers.get('authorization')).toBe(
          'Bearer access-secret',
        );
        expect(request.headers.has('x-api-key')).toBe(false);
        expect(JSON.stringify(request.body)).not.toContain('access-secret');
      }
      expect(JSON.stringify(requests[1].body)).toContain('safe context');
      if (kind === 'openai-subscription') {
        expect(requests[0].url).toBe(
          'https://chatgpt.com/backend-api/codex/responses',
        );
        expect(requests[0].headers.get('chatgpt-account-id')).toBe('account-1');
        expect(requests[0].body).toMatchObject({ store: false, stream: true });
        expect(requests[0].body).not.toHaveProperty('max_output_tokens');
        expect(JSON.stringify(requests[1].body)).not.toContain(
          'item_reference',
        );
        expect(JSON.stringify(requests[1].body)).toContain(
          'function_call_output',
        );
      } else {
        expect(requests[0].url).toBe('https://api.anthropic.com/v1/messages');
        expect(requests[0].headers.get('anthropic-beta')).toContain(
          'oauth-2025-04-20',
        );
      }
    },
  );

  it.each([401, 403, 429, 404, 503])(
    'reports HTTP %s without provider diagnostics or API fallback',
    async (status) => {
      const row = await provider('openai-subscription');
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          new Response('access-secret diagnostic', { status }),
        );
      vi.stubGlobal('fetch', fetchMock);
      const result = generateText({
        model: createSubscriptionModel(row, dataSource),
        prompt: 'test',
        tools,
        maxRetries: 0,
      });
      await expect(result).rejects.toThrow(
        status === 401
          ? 'Reconnect'
          : status === 429
            ? 'quota'
            : status === 403
              ? 'permit'
              : status === 404
                ? 'rejected'
                : 'temporarily unavailable',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(
        (
          await dataSource
            .getRepository(AiProvider)
            .findOneByOrFail({ id: row.id })
        ).connectionStatus,
      ).toBe(status === 401 ? 'reconnect-required' : 'connected');
    },
  );

  it('passes Claude streaming tool calls through the SDK', async () => {
    const row = await provider('anthropic-subscription');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sse([
          {
            type: 'message_start',
            message: {
              ...claudeResponse(),
              content: [],
              stop_reason: null,
              usage: { input_tokens: 10, output_tokens: 0 },
            },
          },
          {
            type: 'content_block_start',
            index: 0,
            content_block: {
              type: 'tool_use',
              id: 'call_1',
              name: 'report_status',
              input: {},
            },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: {
              type: 'input_json_delta',
              partial_json: '{"status":"ok"}',
            },
          },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'message_delta',
            delta: { stop_reason: 'tool_use', stop_sequence: null },
            usage: { output_tokens: 2 },
          },
          { type: 'message_stop' },
        ]),
      ),
    );
    const result = streamText({
      model: createSubscriptionModel(row, dataSource),
      prompt: 'test',
      tools,
      maxRetries: 0,
    });
    expect(await result.toolCalls).toMatchObject([
      { toolName: 'report_status', input: { status: 'ok' } },
    ]);
  });

  it('passes Codex streaming tool calls through the SDK', async () => {
    const row = await provider('openai-subscription');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sse([
          {
            type: 'response.created',
            response: { id: 'resp_1', created_at: 1, model: 'test-model' },
          },
          {
            type: 'response.output_item.added',
            output_index: 0,
            item: {
              type: 'function_call',
              id: 'fc_1',
              call_id: 'call_1',
              name: 'report_status',
              arguments: '',
            },
          },
          {
            type: 'response.function_call_arguments.delta',
            item_id: 'fc_1',
            output_index: 0,
            delta: '{"status":"ok"}',
          },
          {
            type: 'response.output_item.done',
            output_index: 0,
            item: codexResponse().output[0],
          },
          { type: 'response.completed', response: codexResponse() },
        ]),
      ),
    );
    const result = streamText({
      model: createSubscriptionModel(row, dataSource),
      prompt: 'test',
      tools,
      maxRetries: 0,
    });
    expect(await result.toolCalls).toMatchObject([
      { toolName: 'report_status', input: { status: 'ok' } },
    ]);
  });

  it('respects cancellation during a provider request', async () => {
    const row = await provider('openai-subscription');
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url, init) => {
        controller.abort();
        init.signal.throwIfAborted();
      }),
    );
    await expect(
      generateText({
        model: createSubscriptionModel(row, dataSource),
        prompt: 'test',
        abortSignal: controller.signal,
        maxRetries: 0,
      }),
    ).rejects.toThrow();
  });
});

describe('Codex SSE collection', () => {
  it('handles chunk boundaries and CRLF framing', async () => {
    const content = `event: response.completed\r\ndata: ${JSON.stringify({ type: 'response.completed', response: codexResponse() })}\r\n\r\n`;
    const stream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < content.length; i += 7)
          controller.enqueue(new TextEncoder().encode(content.slice(i, i + 7)));
        controller.close();
      },
    });
    expect(
      await (await collectCodexResponse(new Response(stream))).json(),
    ).toEqual(codexResponse());
  });
  it('rejects truncated or failed streams', async () => {
    await expect(
      collectCodexResponse(sse([{ type: 'response.created' }])),
    ).rejects.toThrow('before completion');
    await expect(
      collectCodexResponse(
        sse([
          {
            type: 'response.failed',
            response: { error: 'sensitive diagnostic' },
          },
        ]),
      ),
    ).rejects.toThrow('failed or was interrupted');
  });
});
