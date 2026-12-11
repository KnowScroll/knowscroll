import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelNotSentError, ModelOutcomeUnknownError, ModelRejectedError } from '../../application/ports.js';
import {
  MINIMAX_MESSAGES_URL,
  MINIMAX_QUOTA_URL,
  makeMiniMaxModelPort,
  type MiniMaxSettings,
} from './minimax-model.js';
import {
  answerEvents,
  controlledSse,
  messageEnd,
  messageStart,
  ping,
  sseEvent,
  sseResponse,
  textBlock,
  thinkingBlock,
} from '../messages/sse-fixture.js';

/**
 * Conformance of the MiniMax transport against a fake `fetch` (CI fixture; no network). Every key
 * and response below is a fixture. The real route was exercised separately from the Mac (#231
 * evidence), not here.
 */
const fixtureKey = 'sk-cp-FIXTUREfixtureFIXTUREfixture0000';
const canaries = {
  key: fixtureKey,
  presigned: 'https://oss.example/a.mp4?Signature=canary-presigned-Qw3&Expires=1',
  prompt: 'CANARY PROMPT about my private life',
} as const;

const settings: MiniMaxSettings = {
  apiKey: fixtureKey,
  model: 'MiniMax-M3',
  requestTimeoutMs: 200,
  quotaTimeoutMs: 200,
  quotaFloorPercent: 25,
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
  id: 'msg_fixture_02',
  type: 'message',
  model: 'MiniMax-M3',
  content: [{ type: 'text', text: '{"ok": true}' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 20, output_tokens: 5, cache_read_input_tokens: 0 },
});
const request = { system: 'system text', user: `user text ${canaries.prompt}`, maxOutputTokens: 256 };
const signal = () => new AbortController().signal;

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

describe('the MiniMax transport (fake fetch)', () => {
  it('encodes deterministic canonical bytes with thinking disabled and no credential', () => {
    const port = makeMiniMaxModelPort(settings, fakeFetch(() => new Response(okBody)).impl);
    const first = new TextDecoder().decode(port.encode(request));
    expect(new TextDecoder().decode(port.encode({ ...request }))).toBe(first);
    expect(JSON.parse(first)).toEqual({
      max_tokens: 256,
      messages: [{ content: [{ text: request.user, type: 'text' }], role: 'user' }],
      model: 'MiniMax-M3',
      system: 'system text',
      thinking: { type: 'disabled' },
    });
    expect(first.startsWith('{"max_tokens":256,"messages":')).toBe(true);
    expect(first).not.toContain('sk-cp-');
  });

  it('asks MiniMax-M3.1-Flash for adaptive thinking at the requested effort, M3 for none, and sends the rest no thinking parameter', () => {
    const encoded = (model: MiniMaxSettings['model']) =>
      JSON.parse(
        new TextDecoder().decode(
          makeMiniMaxModelPort({ ...settings, model }, fakeFetch(() => new Response(okBody)).impl).encode({
            ...request,
            effort: 'low',
          }),
        ),
      ) as { model: string; thinking: { type: string }; output_config?: { effort: string } };
    expect(encoded('MiniMax-M3.1-Flash')).toMatchObject({
      model: 'MiniMax-M3.1-Flash',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
    });
    // `disabled` is verified for M3 only; an unverified model is not sent a parameter it may refuse.
    expect(encoded('MiniMax-M3').thinking).toEqual({ type: 'disabled' });
    for (const model of ['MiniMax-M2.7', 'MiniMax-M2.7-highspeed'] as const)
      expect(encoded(model)).not.toHaveProperty('thinking');
    for (const model of ['MiniMax-M3', 'MiniMax-M2.7', 'MiniMax-M2.7-highspeed'] as const)
      expect(encoded(model)).not.toHaveProperty('output_config');
  });

  it('gives a role that names no effort the low effort, so thinking cannot eat a small ceiling', () => {
    const port = makeMiniMaxModelPort(
      { ...settings, model: 'MiniMax-M3.1-Flash' },
      fakeFetch(() => new Response(okBody)).impl,
    );
    expect(JSON.parse(new TextDecoder().decode(port.encode(request)))).toMatchObject({
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
    });
  });

  it('drops thinking blocks, reports thinking tokens and refuses an answer from another model', async () => {
    const flash = { ...settings, model: 'MiniMax-M3.1-Flash' } as const;
    const body = (model: string) =>
      JSON.stringify({
        id: 'msg_fixture_03',
        model,
        content: [
          { type: 'thinking', thinking: 'private reasoning', signature: 'fixture' },
          { type: 'text', text: '{"ok": true}' },
        ],
        stop_reason: 'end_turn',
        usage: { input_tokens: 117, output_tokens: 91, output_tokens_details: { thinking_tokens: 56 } },
      });
    const served = makeMiniMaxModelPort(flash, fakeFetch(() => new Response(body('MiniMax-M3.1-Flash'))).impl);
    const reply = await served.send(served.encode(request), signal());
    expect(reply).toMatchObject({
      usage: { outputTokens: 91, reasoningTokens: 56 },
      answer: { kind: 'text', text: '{"ok": true}', stop: 'end' },
    });
    expect(JSON.stringify(reply)).not.toContain('private reasoning');

    // An unknown model name is silently served by another model: the answer is refused, its usage is charged.
    const substitute = makeMiniMaxModelPort(flash, fakeFetch(() => new Response(body('MiniMax-M3'))).impl);
    const refusal = await thrown(substitute.send(substitute.encode(request), signal()));
    expect(refusal).toBeInstanceOf(ModelRejectedError);
    expect(refusal).toMatchObject({ code: 'MODEL_MISMATCH', usage: { outputTokens: 91 } });
  });

  it('sends exactly the given bytes once, with the key only in a header and redirects not followed', async () => {
    const fetch = fakeFetch(() => new Response(okBody, { status: 200 }));
    const port = makeMiniMaxModelPort(settings, fetch.impl);
    const body = port.encode(request);
    const reply = await port.send(body, signal());
    expect(fetch.calls).toHaveLength(1);
    const [call] = fetch.calls;
    expect(call?.url).toBe(MINIMAX_MESSAGES_URL);
    expect(call?.init.method).toBe('POST');
    expect(call?.init.redirect).toBe('manual');
    expect((call?.init.headers as Record<string, string>)['x-api-key']).toBe(fixtureKey);
    expect(new Uint8Array(call?.init.body as Uint8Array)).toEqual(body);
    expect(reply).toEqual({
      remoteId: 'msg_fixture_02',
      usage: { inputTokens: 20, outputTokens: 5, reasoningTokens: null, cachedTokens: 0 },
      answer: { kind: 'text', text: '{"ok": true}', stop: 'end' },
    });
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
      { type: 'error', error: { type: 'sk_cp_pockeypockeypockeypocke' } },
    ],
    [500, ModelRejectedError, 'HTTP_500', 'internal error'],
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
    const error = await thrown(makeMiniMaxModelPort(settings, fetch.impl).send(new Uint8Array([123, 125]), signal()));
    expect(error).toBeInstanceOf(kind);
    expect((error as { code: string }).code).toBe(code);
    expect(fetch.calls).toHaveLength(1);
    for (const canary of Object.values(canaries))
      expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(canary);
  });

  it('reports connection refusal, DNS and TLS failures as not sent', async () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'CERT_HAS_EXPIRED']) {
      const port = makeMiniMaxModelPort(settings, fakeFetch(() => Promise.reject(networkError(code))).impl);
      const error = await thrown(port.send(new Uint8Array([123, 125]), signal()));
      expect(error).toBeInstanceOf(ModelNotSentError);
      expect((error as ModelNotSentError).code).toBe(`NOT_CONNECTED_${code}`);
    }
  });

  it('reports a reset connection, a timeout after dispatch and a caller abort as unknown', async () => {
    const reset = await thrown(
      makeMiniMaxModelPort(settings, fakeFetch(() => Promise.reject(networkError('ECONNRESET'))).impl).send(
        new Uint8Array([123, 125]),
        signal(),
      ),
    );
    expect(reset).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((reset as ModelOutcomeUnknownError).code).toBe('CONNECTION_RESET');

    const timedOut = await thrown(
      makeMiniMaxModelPort(settings, fakeFetch(hanging).impl).send(new Uint8Array([123, 125]), signal()),
    );
    expect(timedOut).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((timedOut as ModelOutcomeUnknownError).code).toBe('TIMEOUT_AFTER_DISPATCH');

    const caller = new AbortController();
    const aborted = makeMiniMaxModelPort({ ...settings, requestTimeoutMs: 10_000 }, fakeFetch(hanging).impl).send(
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
    const port = makeMiniMaxModelPort(settings, fetch.impl);
    const caller = new AbortController();
    caller.abort();
    expect(await thrown(port.send(new Uint8Array([123, 125]), caller.signal))).toBeInstanceOf(ModelNotSentError);
    expect(await thrown(port.send(new Uint8Array(8_193), signal()))).toBeInstanceOf(ModelNotSentError);
    expect(fetch.calls).toHaveLength(0);
  });

  it('bounds the answer read: a larger 200 body is an unreadable answer, an interrupted one unknown', async () => {
    const large = makeMiniMaxModelPort(settings, fakeFetch(() => new Response('x'.repeat(5_000))).impl);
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
      makeMiniMaxModelPort(settings, fakeFetch(() => new Response(broken)).impl).send(
        new Uint8Array([123, 125]),
        signal(),
      ),
    );
    expect(interrupted).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((interrupted as ModelOutcomeUnknownError).code).toBe('BODY_READ_INTERRUPTED');
  });

  it('observes the quota with one bounded GET and fails closed on anything unexpected', async () => {
    const good = JSON.stringify({
      base_resp: { status_code: 0 },
      model_remains: [
        { model_name: 'general', current_interval_remaining_percent: 80, current_weekly_remaining_percent: 60 },
      ],
    });
    const fetch = fakeFetch(() => new Response(good));
    const port = makeMiniMaxModelPort(settings, fetch.impl);
    expect(await port.observeQuota(signal())).toEqual({
      verdict: 'available',
      intervalRemainingPercent: 80,
      weeklyRemainingPercent: 60,
    });
    expect(fetch.calls[0]?.url).toBe(MINIMAX_QUOTA_URL);
    expect(fetch.calls[0]?.init.method).toBe('GET');
    expect((fetch.calls[0]?.init.headers as Record<string, string>)['authorization']).toBe(`Bearer ${fixtureKey}`);

    const failing: [string, () => Promise<Response> | Response][] = [
      ['QUOTA_HTTP_401', () => new Response('denied', { status: 401 })],
      ['QUOTA_RESPONSE_INVALID', () => new Response('not json')],
      ['QUOTA_TRANSPORT_FAILED', () => Promise.reject(networkError('ECONNREFUSED'))],
    ];
    for (const [reasonCode, respond] of failing)
      expect(await makeMiniMaxModelPort(settings, fakeFetch(respond).impl).observeQuota(signal())).toEqual({
        verdict: 'unavailable',
        intervalRemainingPercent: null,
        weeklyRemainingPercent: null,
        reasonCode,
      });
    expect(await makeMiniMaxModelPort(settings, fakeFetch(hanging).impl).observeQuota(signal())).toMatchObject({
      verdict: 'unavailable',
      reasonCode: 'QUOTA_TIMEOUT',
    });
  });

  it('accepts only a token-plan key and a supported text model', () => {
    expect(() => makeMiniMaxModelPort({ ...settings, apiKey: 'sk-payg-000000000000000000' })).toThrow('token-plan');
    expect(() =>
      makeMiniMaxModelPort({ ...settings, model: 'MiniMax-M3.1-Flash-Preview' as MiniMaxSettings['model'] }),
    ).toThrow('unsupported model');
  });
});

/**
 * Opt-in streaming (D-485): the same transport asks for `"stream": true`, reads the events under an idle limit and an overall ceiling, and
 * gives the very reply a non-streaming call gives. Fake `fetch` and fake timers; no network.
 */
describe('the MiniMax transport, streamed (fake fetch)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The request deadline (240 s in production) is not what bounds a streamed call: these two are.
  const streaming: MiniMaxSettings = {
    ...settings,
    requestTimeoutMs: 240_000,
    stream: { idleTimeoutMs: 120_000, ceilingMs: 900_000 },
    maxReplyBytes: 65_536,
  };
  const bytes = new Uint8Array([123, 125]);

  it('asks for a stream only when configured to, and only that changes the request', () => {
    const decode = (port: ReturnType<typeof makeMiniMaxModelPort>) =>
      JSON.parse(new TextDecoder().decode(port.encode(request))) as Record<string, unknown>;
    const off = decode(makeMiniMaxModelPort(settings, fakeFetch(() => new Response(okBody)).impl));
    const on = decode(makeMiniMaxModelPort(streaming, fakeFetch(() => new Response(okBody)).impl));
    expect(off).not.toHaveProperty('stream');
    expect(on['stream']).toBe(true);
    expect({ ...on, stream: undefined }).toEqual({ ...off, stream: undefined });
  });

  it('answers a normal streamed answer as the non-streaming call would', async () => {
    const fetch = fakeFetch(() => sseResponse(answerEvents('MiniMax-M3', ['{"ok":', ' true}'])));
    const port = makeMiniMaxModelPort(streaming, fetch.impl);
    const reply = await port.send(port.encode(request), signal());
    expect(reply).toEqual({
      remoteId: 'msg_fixture_stream_01',
      usage: { inputTokens: 20, outputTokens: 42, reasoningTokens: null, cachedTokens: null },
      answer: { kind: 'text', text: '{"ok": true}', stop: 'end' },
    });
    expect(fetch.calls).toHaveLength(1);
    expect(fetch.calls[0]?.url).toBe(MINIMAX_MESSAGES_URL);
    expect(fetch.calls[0]?.init.headers).toMatchObject({ accept: 'text/event-stream', 'x-api-key': fixtureKey });
  });

  it('survives a steady answer that takes far longer than the 300 s a plain request may wait', async () => {
    vi.useFakeTimers();
    const sse = controlledSse();
    const port = makeMiniMaxModelPort(streaming, fakeFetch(() => sse.response).impl);
    const sent = port.send(bytes, signal());
    // One event a minute for thirteen minutes: past 300 s and past the plain 240 s deadline, with the idle limit never reached and the
    // 15 minute ceiling not reached either.
    const events = [
      messageStart('MiniMax-M3'),
      ...thinkingBlock(0, ['a', 'long', 'think']),
      ...textBlock(1, ['{"a"', ': 1}']),
      ...messageEnd('end_turn', 9),
    ];
    expect(events.length).toBeGreaterThanOrEqual(13);
    for (const event of events) {
      sse.push(event);
      await vi.advanceTimersByTimeAsync(60_000);
    }
    sse.end();
    const reply = await sent;
    expect(reply.answer).toEqual({ kind: 'text', text: '{"a": 1}', stop: 'end' });
  });

  it('is unknown when nothing arrives for the idle limit, however little of the ceiling has passed', async () => {
    vi.useFakeTimers();
    const sse = controlledSse();
    const port = makeMiniMaxModelPort(streaming, fakeFetch(() => sse.response).impl);
    const sent = thrown(port.send(bytes, signal()));
    sse.push(messageStart('MiniMax-M3'));
    await vi.advanceTimersByTimeAsync(119_000);
    sse.push(ping());
    await vi.advanceTimersByTimeAsync(119_000);
    const afterSilence = await Promise.race([sent, Promise.resolve('still waiting')]);
    expect(afterSilence).toBe('still waiting');
    await vi.advanceTimersByTimeAsync(2_000);
    const error = await sent;
    expect(error).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((error as ModelOutcomeUnknownError).code).toBe('STREAM_IDLE_TIMEOUT');
  });

  it('is unknown at the overall ceiling even when events keep coming', async () => {
    vi.useFakeTimers();
    const sse = controlledSse();
    const port = makeMiniMaxModelPort(
      { ...streaming, stream: { idleTimeoutMs: 120_000, ceilingMs: 900_000 } },
      fakeFetch(() => sse.response).impl,
    );
    const sent = thrown(port.send(bytes, signal()));
    sse.push(messageStart('MiniMax-M3'));
    for (let minute = 0; minute < 16; minute += 1) {
      await vi.advanceTimersByTimeAsync(60_000);
      sse.push(ping());
    }
    const error = await sent;
    expect(error).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((error as ModelOutcomeUnknownError).code).toBe('STREAM_CEILING_TIMEOUT');
  });

  it('is unknown when the connection is cut mid-stream, or the body ends before message_stop', async () => {
    const cut = controlledSse();
    const port = makeMiniMaxModelPort(streaming, fakeFetch(() => cut.response).impl);
    const sent = thrown(port.send(bytes, signal()));
    cut.push(messageStart('MiniMax-M3') + textBlock(0, ['{"a"']).slice(0, 2).join(''));
    cut.fail(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
    const reset = await sent;
    expect(reset).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((reset as ModelOutcomeUnknownError).code).toBe('BODY_READ_INTERRUPTED');

    const early = await thrown(
      makeMiniMaxModelPort(
        streaming,
        fakeFetch(() => sseResponse(answerEvents('MiniMax-M3', ['x']).slice(0, -1))).impl,
      ).send(bytes, signal()),
    );
    expect(early).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((early as ModelOutcomeUnknownError).code).toBe('STREAM_ENDED_EARLY');
  });

  it('is unknown when the caller aborts a stream that is being read', async () => {
    const sse = controlledSse();
    const caller = new AbortController();
    const sent = thrown(makeMiniMaxModelPort(streaming, fakeFetch(() => sse.response).impl).send(bytes, caller.signal));
    sse.push(messageStart('MiniMax-M3'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    caller.abort();
    const error = await sent;
    expect(error).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((error as ModelOutcomeUnknownError).code).toBe('ABORTED_AFTER_DISPATCH');
  });

  it('reports a max_tokens stop with its text, and with no text at all when thinking used the budget', async () => {
    const withText = await makeMiniMaxModelPort(
      streaming,
      fakeFetch(() => sseResponse(answerEvents('MiniMax-M3', ['{"cut'], { stopReason: 'max_tokens' }))).impl,
    ).send(bytes, signal());
    expect(withText.answer).toEqual({ kind: 'text', text: '{"cut', stop: 'max_tokens' });
    const thinkingOnly = await makeMiniMaxModelPort(
      streaming,
      fakeFetch(() =>
        sseResponse([
          messageStart('MiniMax-M3'),
          ...thinkingBlock(0, ['a long think']),
          ...messageEnd('max_tokens', 32_000),
        ]),
      ).impl,
    ).send(bytes, signal());
    expect(thinkingOnly.answer).toEqual({ kind: 'text', text: '', stop: 'max_tokens' });
    expect(thinkingOnly.usage.outputTokens).toBe(32_000);
  });

  it('records malformed events as an unreadable answer, an error event as a rejection and another model as MODEL_MISMATCH', async () => {
    const malformed = await makeMiniMaxModelPort(
      streaming,
      fakeFetch(() => sseResponse([messageStart('MiniMax-M3'), 'event: content_block_delta\ndata: {"type": oops\n\n']))
        .impl,
    ).send(bytes, signal());
    expect(malformed.answer).toMatchObject({ kind: 'unreadable', code: 'STREAM_EVENT_NOT_JSON' });
    expect(malformed.usage.inputTokens).toBe(20);

    const errored = await thrown(
      makeMiniMaxModelPort(
        streaming,
        fakeFetch(() =>
          sseResponse([
            messageStart('MiniMax-M3'),
            sseEvent('error', { type: 'error', error: { type: 'overloaded_error' } }),
          ]),
        ).impl,
      ).send(bytes, signal()),
    );
    expect(errored).toBeInstanceOf(ModelRejectedError);
    expect((errored as ModelRejectedError).code).toBe('PROVIDER_ERROR_OVERLOADED_ERROR');

    const substitute = await thrown(
      makeMiniMaxModelPort(streaming, fakeFetch(() => sseResponse(answerEvents('MiniMax-M2.7', ['x']))).impl).send(
        bytes,
        signal(),
      ),
    );
    expect((substitute as ModelRejectedError).code).toBe('MODEL_MISMATCH');
    expect((substitute as ModelRejectedError).usage?.outputTokens).toBe(42);
  });

  it('keeps every status mapping and reads a plain JSON answer to a streaming request as it always was', async () => {
    const limited = await thrown(
      makeMiniMaxModelPort(
        streaming,
        fakeFetch(() => new Response('{"type":"error","error":{"type":"rate_limit_error"}}', { status: 429 })).impl,
      ).send(bytes, signal()),
    );
    expect(limited).toBeInstanceOf(ModelRejectedError);
    expect((limited as ModelRejectedError).code).toBe('HTTP_429_RATE_LIMIT_ERROR');
    const gateway = await thrown(
      makeMiniMaxModelPort(streaming, fakeFetch(() => new Response('', { status: 504 })).impl).send(bytes, signal()),
    );
    expect(gateway).toBeInstanceOf(ModelOutcomeUnknownError);
    const json = await makeMiniMaxModelPort(
      streaming,
      fakeFetch(() => new Response(okBody, { headers: { 'content-type': 'application/json' } })).impl,
    ).send(bytes, signal());
    expect(json.answer).toEqual({ kind: 'text', text: '{"ok": true}', stop: 'end' });
  });

  it('still refuses what never left: an aborted signal, an oversized request, a refused connection', async () => {
    const fetch = fakeFetch(() => sseResponse([]));
    const port = makeMiniMaxModelPort(streaming, fetch.impl);
    const caller = new AbortController();
    caller.abort();
    expect(await thrown(port.send(bytes, caller.signal))).toBeInstanceOf(ModelNotSentError);
    expect(await thrown(port.send(new Uint8Array(8_193), signal()))).toBeInstanceOf(ModelNotSentError);
    expect(fetch.calls).toHaveLength(0);
    const refused = await thrown(
      makeMiniMaxModelPort(streaming, fakeFetch(() => Promise.reject(networkError('ECONNREFUSED'))).impl).send(
        bytes,
        signal(),
      ),
    );
    expect(refused).toBeInstanceOf(ModelNotSentError);
  });
});
