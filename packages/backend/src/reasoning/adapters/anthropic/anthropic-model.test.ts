import { describe, expect, it, vi } from 'vitest';
import { ModelNotSentError, ModelOutcomeUnknownError, ModelRejectedError } from '../../application/ports.js';
import {
  ANTHROPIC_API_VERSION,
  ANTHROPIC_MESSAGES_URL,
  makeAnthropicModelPort,
  type AnthropicSettings,
} from './anthropic-model.js';
import { answerEvents, controlledSse, messageStart, sseEvent, sseResponse } from '../messages/sse-fixture.js';

/**
 * Conformance of the Anthropic transport against a fake `fetch` (CI fixture; no network). Every key and
 * response below is a fixture shaped like the documented Messages fields, not provider output: the first
 * real answer is the coordinator's to read (what `model` it carries decides `ANTHROPIC_RESPONSE_MODEL_IDS`).
 */
const fixtureKey = 'sk-ant-FIXTUREfixtureFIXTUREfixture0000';
const canaries = {
  key: fixtureKey,
  presigned: 'https://oss.example/a.mp4?Signature=canary-presigned-Qw3&Expires=1',
  prompt: 'CANARY PROMPT about my private life',
} as const;

const settings: AnthropicSettings = {
  apiKey: fixtureKey,
  model: 'claude-sonnet-5-5',
  requestTimeoutMs: 200,
  maxReplyBytes: 4_096,
  maxRequestBytes: 8_192,
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function fakeFetch(respond: (call: Call) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const impl = ((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const call = { url, init: init ?? {} };
    calls.push(call);
    return Promise.resolve(respond(call));
  }) as typeof fetch;
  return { impl, calls };
}

const okBody = JSON.stringify({
  id: 'msg_fixture_01',
  type: 'message',
  role: 'assistant',
  model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text: '{"ok": true}' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 20, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});
const request = { system: 'system text', user: `user text ${canaries.prompt}`, maxOutputTokens: 256 };
const signal = () => new AbortController().signal;
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/** A fetch that never answers until its signal aborts (the adapter's deadline or the caller). */
const hanging = (call: Call) =>
  new Promise<Response>((_, reject) => {
    call.init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });

function networkError(code: string): TypeError {
  return new TypeError('fetch failed', {
    cause: Object.assign(new Error(`connect ${code} ${canaries.prompt}`), { code }),
  });
}

async function thrown(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('the Anthropic transport (fake fetch)', () => {
  it('encodes deterministic canonical bytes with adaptive thinking, the effort and no credential', () => {
    const port = makeAnthropicModelPort(settings, fakeFetch(() => new Response(okBody)).impl);
    expect(port.provider).toBe('anthropic');
    expect(port.model).toBe('claude-sonnet-5-5');
    const first = decode(port.encode({ ...request, effort: 'medium' }));
    expect(decode(port.encode({ ...request, effort: 'medium' }))).toBe(first);
    expect(JSON.parse(first)).toEqual({
      max_tokens: 256,
      messages: [{ content: [{ text: request.user, type: 'text' }], role: 'user' }],
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'medium' },
      system: 'system text',
      thinking: { type: 'adaptive' },
    });
    expect(first.startsWith('{"max_tokens":256,"messages":')).toBe(true);
    expect(first).not.toContain('sk-ant-');
  });

  it('never sends a thinking budget, a sampling parameter, a tool or a stream flag (each is a 400 or off the plan)', () => {
    const port = makeAnthropicModelPort(settings, fakeFetch(() => new Response(okBody)).impl);
    const body = JSON.parse(decode(port.encode(request))) as Record<string, unknown>;
    for (const field of ['temperature', 'top_p', 'top_k', 'tools', 'tool_choice', 'stream', 'budget_tokens'])
      expect(body).not.toHaveProperty(field);
    expect(body['thinking']).toEqual({ type: 'adaptive' });
  });

  it('gives a role that names no effort the low effort, so thinking cannot eat a small ceiling', () => {
    const port = makeAnthropicModelPort(settings, fakeFetch(() => new Response(okBody)).impl);
    expect(JSON.parse(decode(port.encode(request)))).toMatchObject({ output_config: { effort: 'low' } });
  });

  it('sends exactly the given bytes once, with the key and the API version only in headers and redirects not followed', async () => {
    const fetch = fakeFetch(() => new Response(okBody, { status: 200 }));
    const port = makeAnthropicModelPort(settings, fetch.impl);
    const body = port.encode(request);
    const reply = await port.send(body, signal());
    expect(fetch.calls).toHaveLength(1);
    const [call] = fetch.calls;
    expect(call?.url).toBe(ANTHROPIC_MESSAGES_URL);
    expect(ANTHROPIC_MESSAGES_URL).toBe('https://api.anthropic.com/v1/messages');
    expect(call?.init.method).toBe('POST');
    expect(call?.init.redirect).toBe('manual');
    const headers = call?.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe(fixtureKey);
    expect(headers['anthropic-version']).toBe(ANTHROPIC_API_VERSION);
    expect(Object.keys(headers).sort()).toEqual(['anthropic-version', 'content-type', 'x-api-key']);
    expect(new Uint8Array(call?.init.body as Uint8Array)).toEqual(body);
    expect(reply).toEqual({
      remoteId: 'msg_fixture_01',
      usage: { inputTokens: 20, outputTokens: 5, reasoningTokens: null, cachedTokens: 0 },
      answer: { kind: 'text', text: '{"ok": true}', stop: 'end' },
    });
  });

  it('counts cache writes with the input and cache reads apart, drops (empty) thinking blocks and reads fenced answers as text', async () => {
    const body = JSON.stringify({
      id: 'msg_fixture_02',
      model: 'claude-sonnet-5-5',
      content: [
        { type: 'thinking', thinking: '', signature: 'fixture' },
        { type: 'text', text: '```json\n{"ok": true}\n```' },
      ],
      stop_reason: 'end_turn',
      usage: { input_tokens: 100, output_tokens: 91, cache_creation_input_tokens: 40, cache_read_input_tokens: 500 },
    });
    const port = makeAnthropicModelPort(settings, fakeFetch(() => new Response(body)).impl);
    expect(await port.send(port.encode(request), signal())).toMatchObject({
      usage: { inputTokens: 140, outputTokens: 91, cachedTokens: 500 },
      answer: { kind: 'text', text: '```json\n{"ok": true}\n```', stop: 'end' },
    });
  });

  it('reports a cut-off reply, a safety decline and a model that is not the configured one', async () => {
    const reply = (extra: Record<string, unknown>) =>
      JSON.stringify({
        id: 'msg_fixture_03',
        model: 'claude-sonnet-5-5',
        usage: { input_tokens: 10, output_tokens: 20 },
        ...extra,
      });
    const cut = makeAnthropicModelPort(
      settings,
      fakeFetch(
        () =>
          new Response(
            reply({ content: [{ type: 'thinking', thinking: '', signature: 'x' }], stop_reason: 'max_tokens' }),
          ),
      ).impl,
    );
    expect(await cut.send(cut.encode(request), signal())).toMatchObject({
      answer: { kind: 'text', text: '', stop: 'max_tokens' },
    });
    const declined = makeAnthropicModelPort(
      settings,
      fakeFetch(() => new Response(reply({ content: [], stop_reason: 'refusal' }))).impl,
    );
    expect(await declined.send(declined.encode(request), signal())).toMatchObject({
      answer: { kind: 'unreadable', code: 'REPLY_REFUSED' },
    });
    // Another model's answer is refused whole and its usage is still charged (D-031); an id is compared whole, never as a prefix.
    for (const model of ['claude-sonnet-5', 'claude-sonnet-5-5-20260101', 'claude-opus-5-5']) {
      const substitute = makeAnthropicModelPort(
        settings,
        fakeFetch(
          () => new Response(reply({ model, content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn' })),
        ).impl,
      );
      const error = await thrown(substitute.send(substitute.encode(request), signal()));
      expect(error).toBeInstanceOf(ModelRejectedError);
      expect(error).toMatchObject({ code: 'MODEL_MISMATCH', usage: { outputTokens: 20 } });
    }
  });

  it.each([
    [
      400,
      ModelRejectedError,
      'HTTP_400_INVALID_REQUEST_ERROR',
      { type: 'error', error: { type: 'invalid_request_error' } },
    ],
    [
      401,
      ModelRejectedError,
      'HTTP_401_AUTHENTICATION_ERROR',
      { type: 'error', error: { type: 'authentication_error' } },
    ],
    [429, ModelRejectedError, 'HTTP_429_RATE_LIMIT_ERROR', { type: 'error', error: { type: 'rate_limit_error' } }],
    [
      400,
      ModelRejectedError,
      'HTTP_400_UNRECOGNISED',
      { type: 'error', error: { type: 'sk_ant_pockeypockeypockeypocke' } },
    ],
    [500, ModelRejectedError, 'HTTP_500_API_ERROR', { type: 'error', error: { type: 'api_error' } }],
    [503, ModelRejectedError, 'HTTP_503', ''],
    [529, ModelRejectedError, 'HTTP_529_OVERLOADED_ERROR', { type: 'error', error: { type: 'overloaded_error' } }],
    [502, ModelOutcomeUnknownError, 'HTTP_502', '<html>bad gateway</html>'],
    [504, ModelOutcomeUnknownError, 'HTTP_504', ''],
    [301, ModelRejectedError, 'HTTP_301', ''],
  ])('maps HTTP %i to %o (%s), reading no message', async (status, kind, code, body) => {
    const text =
      typeof body === 'string' ? body : JSON.stringify({ ...body, message: `${canaries.key} ${canaries.presigned}` });
    const fetch = fakeFetch(
      () =>
        new Response(status === 301 ? null : text, {
          status,
          headers: status === 301 ? { location: canaries.presigned } : {},
        }),
    );
    const error = await thrown(makeAnthropicModelPort(settings, fetch.impl).send(new Uint8Array([123, 125]), signal()));
    expect(error).toBeInstanceOf(kind);
    expect((error as { code: string }).code).toBe(code);
    expect(fetch.calls).toHaveLength(1);
    for (const canary of Object.values(canaries))
      expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(canary);
  });

  it('reports connection refusal, DNS and TLS failures as not sent', async () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'CERT_HAS_EXPIRED']) {
      const port = makeAnthropicModelPort(settings, fakeFetch(() => Promise.reject(networkError(code))).impl);
      const error = await thrown(port.send(new Uint8Array([123, 125]), signal()));
      expect(error).toBeInstanceOf(ModelNotSentError);
      expect((error as ModelNotSentError).code).toBe(`NOT_CONNECTED_${code}`);
    }
  });

  it('reports a reset connection, a timeout after dispatch and a caller abort as unknown (never resent)', async () => {
    const resetFetch = fakeFetch(() => Promise.reject(networkError('ECONNRESET')));
    const reset = await thrown(
      makeAnthropicModelPort(settings, resetFetch.impl).send(new Uint8Array([123, 125]), signal()),
    );
    expect(reset).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((reset as ModelOutcomeUnknownError).code).toBe('CONNECTION_RESET');
    expect(resetFetch.calls).toHaveLength(1);

    const hangingFetch = fakeFetch(hanging);
    const timedOut = await thrown(
      makeAnthropicModelPort(settings, hangingFetch.impl).send(new Uint8Array([123, 125]), signal()),
    );
    expect(timedOut).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((timedOut as ModelOutcomeUnknownError).code).toBe('TIMEOUT_AFTER_DISPATCH');
    expect(hangingFetch.calls).toHaveLength(1);

    const caller = new AbortController();
    const aborted = makeAnthropicModelPort({ ...settings, requestTimeoutMs: 10_000 }, fakeFetch(hanging).impl).send(
      new Uint8Array([123, 125]),
      caller.signal,
    );
    caller.abort();
    const abortError = await thrown(aborted);
    expect(abortError).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((abortError as ModelOutcomeUnknownError).code).toBe('ABORTED_AFTER_DISPATCH');
  });

  it('refuses to send an already aborted or oversized request (nothing leaves)', async () => {
    const fetch = fakeFetch(() => new Response(okBody));
    const port = makeAnthropicModelPort(settings, fetch.impl);
    const caller = new AbortController();
    caller.abort();
    expect(await thrown(port.send(new Uint8Array([123, 125]), caller.signal))).toBeInstanceOf(ModelNotSentError);
    expect(await thrown(port.send(new Uint8Array(8_193), signal()))).toBeInstanceOf(ModelNotSentError);
    expect(fetch.calls).toHaveLength(0);
  });

  it('bounds the answer read: a larger 200 body is an unreadable answer, an interrupted one unknown', async () => {
    const large = makeAnthropicModelPort(settings, fakeFetch(() => new Response('x'.repeat(5_000))).impl);
    expect(await large.send(new Uint8Array([123, 125]), signal())).toEqual({
      usage: { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null },
      answer: { kind: 'unreadable', code: 'REPLY_TOO_LARGE' },
    });
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"id":'));
        controller.error(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
      },
    });
    const interrupted = await thrown(
      makeAnthropicModelPort(settings, fakeFetch(() => new Response(broken)).impl).send(
        new Uint8Array([123, 125]),
        signal(),
      ),
    );
    expect(interrupted).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((interrupted as ModelOutcomeUnknownError).code).toBe('BODY_READ_INTERRUPTED');
  });

  it('has no quota to observe: not applicable, and no network call', async () => {
    const fetch = fakeFetch(() => new Response('unexpected'));
    const port = makeAnthropicModelPort(settings, fetch.impl);
    expect(await port.observeQuota(signal())).toEqual({
      verdict: 'not_applicable',
      intervalRemainingPercent: null,
      weeklyRemainingPercent: null,
    });
    expect(fetch.calls).toHaveLength(0);
  });

  it('accepts only a Console key and the listed model', () => {
    expect(() => makeAnthropicModelPort({ ...settings, apiKey: 'sk-cp-000000000000000000' })).toThrow('sk-ant-');
    expect(() => makeAnthropicModelPort({ ...settings, apiKey: '' })).toThrow('sk-ant-');
    expect(() => makeAnthropicModelPort({ ...settings, apiKey: 'sk-ant-admin01-000000000000000000' })).toThrow('admin');
    expect(() =>
      makeAnthropicModelPort({ ...settings, model: 'claude-sonnet-5-5-20260101' as AnthropicSettings['model'] }),
    ).toThrow('unsupported model');
  });
});

/** Opt-in streaming (D-485): the same events, the same reply; the Anthropic API and MiniMax speak one stream. */
describe('the Anthropic transport, streamed (fake fetch)', () => {
  const streaming: AnthropicSettings = {
    ...settings,
    requestTimeoutMs: 240_000,
    stream: { idleTimeoutMs: 120_000, ceilingMs: 900_000 },
    maxReplyBytes: 65_536,
  };
  const bytes = new Uint8Array([123, 125]);

  it('adds stream: true to the request and nothing else, only when configured', () => {
    const encoded = (of: AnthropicSettings) =>
      JSON.parse(
        decode(makeAnthropicModelPort(of, fakeFetch(() => new Response(okBody)).impl).encode(request)),
      ) as Record<string, unknown>;
    const off = encoded(settings);
    const on = encoded(streaming);
    expect(off).not.toHaveProperty('stream');
    expect({ ...on, stream: undefined }).toEqual({ ...off, stream: undefined });
    expect(on['stream']).toBe(true);
  });

  it('answers a streamed answer as the non-streaming call would, checking the model by its list of ids', async () => {
    const fetch = fakeFetch(() => sseResponse(answerEvents('claude-sonnet-5-5', ['{"ok":', ' true}'])));
    const port = makeAnthropicModelPort(streaming, fetch.impl);
    expect(await port.send(port.encode(request), signal())).toEqual({
      remoteId: 'msg_fixture_stream_01',
      usage: { inputTokens: 20, outputTokens: 42, reasoningTokens: null, cachedTokens: null },
      answer: { kind: 'text', text: '{"ok": true}', stop: 'end' },
    });
    expect(fetch.calls[0]?.init.headers).toMatchObject({
      accept: 'text/event-stream',
      'anthropic-version': ANTHROPIC_API_VERSION,
    });
    const other = await thrown(
      makeAnthropicModelPort(streaming, fakeFetch(() => sseResponse(answerEvents('claude-sonnet-5', ['x']))).impl).send(
        bytes,
        signal(),
      ),
    );
    expect((other as ModelRejectedError).code).toBe('MODEL_MISMATCH');
  });

  it('is unknown after an idle stall, a cut connection and a stream that ends early; a refusal is named', async () => {
    vi.useFakeTimers();
    try {
      const sse = controlledSse();
      const sent = thrown(makeAnthropicModelPort(streaming, fakeFetch(() => sse.response).impl).send(bytes, signal()));
      sse.push(messageStart('claude-sonnet-5-5'));
      await vi.advanceTimersByTimeAsync(121_000);
      expect((await sent) as ModelOutcomeUnknownError).toMatchObject({ code: 'STREAM_IDLE_TIMEOUT' });
    } finally {
      vi.useRealTimers();
    }
    const cut = controlledSse();
    const reset = thrown(makeAnthropicModelPort(streaming, fakeFetch(() => cut.response).impl).send(bytes, signal()));
    cut.push(messageStart('claude-sonnet-5-5'));
    cut.fail(new Error('socket hang up'));
    expect(await reset).toMatchObject({ code: 'BODY_READ_INTERRUPTED' });
    const early = await thrown(
      makeAnthropicModelPort(streaming, fakeFetch(() => sseResponse([messageStart('claude-sonnet-5-5')])).impl).send(
        bytes,
        signal(),
      ),
    );
    expect(early).toMatchObject({ code: 'STREAM_ENDED_EARLY' });
    const refusal = await makeAnthropicModelPort(
      streaming,
      fakeFetch(() =>
        sseResponse([
          messageStart('claude-sonnet-5-5'),
          sseEvent('message_delta', {
            type: 'message_delta',
            delta: { stop_reason: 'refusal' },
            usage: { output_tokens: 3 },
          }),
          sseEvent('message_stop', { type: 'message_stop' }),
        ]),
      ).impl,
    ).send(bytes, signal());
    expect(refusal.answer).toMatchObject({ kind: 'unreadable', code: 'REPLY_REFUSED' });
  });
});
