import { describe, expect, it } from 'vitest';
import { ModelOutcomeUnknownError, ModelRejectedError } from '../../application/ports.js';
import { readMessagesStream, streamedReply, MAX_STREAM_WIRE_BYTES } from './stream.js';
import { streamDeadline } from './transport.js';
import {
  answerEvents,
  messageEnd,
  messageStart,
  ping,
  sseEvent,
  sseResponse,
  textBlock,
  thinkingBlock,
} from './sse-fixture.js';

const options = { maxReplyBytes: 4_096, signal: new AbortController().signal, onChunk: () => undefined };
const MODEL = 'MiniMax-M3';

async function bodyOf(chunks: readonly string[], overrides: Partial<typeof options> = {}) {
  const result = await readMessagesStream(sseResponse(chunks), { ...options, ...overrides });
  if (result.kind !== 'message') throw new Error(`expected a message, got ${result.kind}`);
  return JSON.parse(result.body) as Record<string, unknown>;
}

describe('assembling a streamed Messages answer', () => {
  it('builds the body a non-streaming call returns: text blocks in order, thinking dropped, usage merged', async () => {
    const body = await bodyOf(answerEvents(MODEL, ['{"a":', ' 1}']));
    expect(body).toMatchObject({
      id: 'msg_fixture_stream_01',
      type: 'message',
      model: MODEL,
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{"a": 1}' }],
      usage: { input_tokens: 20, output_tokens: 42 },
    });
  });

  it('keeps several text blocks in index order, whatever order they finished in', async () => {
    const body = await bodyOf([
      messageStart(MODEL),
      ...textBlock(1, ['second']),
      ...textBlock(0, ['first ']),
      ...messageEnd('end_turn', 3),
    ]);
    expect(body['content']).toEqual([
      { type: 'text', text: 'first ' },
      { type: 'text', text: 'second' },
    ]);
  });

  it('reads events split anywhere in a chunk, CRLF framing, comments, and events it does not know', async () => {
    const whole = [
      ': keep-alive\r\n\r\n',
      ...answerEvents(MODEL, ['hel', 'lo']),
      sseEvent('some_future_event', { type: 'some_future_event', anything: true }),
    ]
      .join('')
      .replaceAll('\n', '\r\n');
    const pieces = whole.match(/[\s\S]{1,7}/gu) ?? [];
    expect((await bodyOf(pieces))['content']).toEqual([{ type: 'text', text: 'hello' }]);
  });

  it('stops at message_stop: bytes after it are never read', async () => {
    const body = await bodyOf([...answerEvents(MODEL, ['done']), 'data: this is not json\n\n']);
    expect(body['content']).toEqual([{ type: 'text', text: 'done' }]);
  });

  it('takes a text delta for a block that was never announced as text', async () => {
    const body = await bodyOf([
      messageStart(MODEL),
      sseEvent('content_block_delta', {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: 'x' },
      }),
      ...messageEnd('end_turn', 1),
    ]);
    expect(body['content']).toEqual([{ type: 'text', text: 'x' }]);
  });

  it('answers incomplete when the body ends before message_stop, and when there is no body', async () => {
    const early = await readMessagesStream(sseResponse(answerEvents(MODEL, ['x']).slice(0, -1)), options);
    expect(early).toEqual({ kind: 'incomplete' });
    expect(await readMessagesStream(new Response(null, { status: 200 }), options)).toEqual({ kind: 'incomplete' });
    // An event cut off in the middle (no blank line after it) is not an event.
    const cut = await readMessagesStream(
      sseResponse([messageStart(MODEL), 'event: message_stop\ndata: {"type":"message_stop"}']),
      options,
    );
    expect(cut).toEqual({ kind: 'incomplete' });
  });

  it('answers malformed for an event that is not a JSON object, with the usage seen so far', async () => {
    const notJson = await readMessagesStream(
      sseResponse([messageStart(MODEL), 'event: content_block_delta\ndata: {"type": "content_block_delta", \n\n']),
      options,
    );
    expect(notJson).toMatchObject({ kind: 'malformed', code: 'STREAM_EVENT_NOT_JSON' });
    expect(notJson.kind === 'malformed' && notJson.usage.inputTokens).toBe(20);
    const array = await readMessagesStream(sseResponse(['data: [1, 2]\n\n']), options);
    expect(array).toMatchObject({ kind: 'malformed', detail: '[1, 2]' });
    const bounded = await readMessagesStream(sseResponse([`data: ${'x'.repeat(5_000)}\n\n`]), options);
    expect(bounded.kind === 'malformed' && bounded.detail.length).toBe(2_000);
  });

  it('ignores deltas with a bad index or a bad shape instead of guessing', async () => {
    const body = await bodyOf([
      messageStart(MODEL),
      ...textBlock(0, ['ok']),
      sseEvent('content_block_delta', {
        type: 'content_block_delta',
        index: -1,
        delta: { type: 'text_delta', text: 'no' },
      }),
      sseEvent('content_block_delta', {
        type: 'content_block_delta',
        index: 'zero',
        delta: { type: 'text_delta', text: 'no' },
      }),
      sseEvent('content_block_delta', {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: 7 },
      }),
      sseEvent('content_block_start', {
        type: 'content_block_start',
        index: 99_999,
        content_block: { type: 'text', text: 'no' },
      }),
      ...messageEnd('end_turn', 2),
    ]);
    expect(body['content']).toEqual([{ type: 'text', text: 'ok' }]);
  });

  it('answers error for an error event or a failing base_resp, keeping the usage the stream had reported', async () => {
    const overloaded = await readMessagesStream(
      sseResponse([
        messageStart(MODEL),
        sseEvent('error', { type: 'error', error: { type: 'overloaded_error', message: 'secret detail' } }),
      ]),
      options,
    );
    expect(overloaded).toMatchObject({ kind: 'error', code: 'PROVIDER_ERROR_OVERLOADED_ERROR' });
    expect(overloaded.kind === 'error' && overloaded.usage.inputTokens).toBe(20);
    const unknownType = await readMessagesStream(
      sseResponse([sseEvent('error', { type: 'error', error: { type: 'attacker_chosen_text' } })]),
      options,
    );
    expect(unknownType).toMatchObject({ code: 'PROVIDER_ERROR_UNRECOGNISED' });
    const base = await readMessagesStream(
      sseResponse([sseEvent('message_delta', { type: 'message_delta', base_resp: { status_code: 1002 } })]),
      options,
    );
    expect(base).toMatchObject({ kind: 'error', code: 'PROVIDER_ERROR_MINIMAX_1002' });
  });

  it('bounds the answer text, the wire and an unfinished line', async () => {
    const text = await readMessagesStream(
      sseResponse([messageStart(MODEL), ...textBlock(0, ['x'.repeat(4_097)])]),
      options,
    );
    expect(text).toEqual({ kind: 'too_large' });
    // Thinking is not kept, so only the wire bound limits it.
    const think = await readMessagesStream(
      sseResponse([
        messageStart(MODEL),
        ...thinkingBlock(0, ['t'.repeat(300_000)]),
        ...textBlock(1, ['ok']),
        ...messageEnd('end_turn', 1),
      ]),
      options,
    );
    expect(think.kind).toBe('message');
    const line = await readMessagesStream(sseResponse(['data: ' + 'y'.repeat(1_100_000)]), options);
    expect(line).toEqual({ kind: 'too_large' });
    expect(MAX_STREAM_WIRE_BYTES).toBeGreaterThan(8 * 1024 * 1024);
  });
});

describe('the reply of a streamed call', () => {
  const expected = { maxReplyBytes: 4_096, expectedModel: MODEL };
  const live = () => streamDeadline(new AbortController().signal, { idleTimeoutMs: 5_000, ceilingMs: 10_000 });

  it('is the reply a non-streaming call gives: stop reason, usage, remote id, framing stripped', async () => {
    const limit = live();
    const reply = await streamedReply(
      sseResponse(answerEvents(MODEL, ['<think>', 'x', '</think>', '{"ok":true}'], { stopReason: 'max_tokens' })),
      limit,
      expected,
    );
    limit.dispose();
    expect(reply).toEqual({
      remoteId: 'msg_fixture_stream_01',
      usage: { inputTokens: 20, outputTokens: 42, reasoningTokens: null, cachedTokens: null },
      answer: { kind: 'text', text: '{"ok":true}', stop: 'max_tokens' },
    });
  });

  it('is a conclusive MODEL_MISMATCH rejection, with its usage, for another model (D-031)', async () => {
    const limit = live();
    const error = await streamedReply(sseResponse(answerEvents('some-other-model', ['x'])), limit, expected).catch(
      (e: unknown) => e,
    );
    limit.dispose();
    expect(error).toBeInstanceOf(ModelRejectedError);
    expect((error as ModelRejectedError).code).toBe('MODEL_MISMATCH');
    expect((error as ModelRejectedError).usage?.outputTokens).toBe(42);
  });

  it('is a rejection for an error event and unknown for a body that ended early', async () => {
    const limit = live();
    const rejected = await streamedReply(
      sseResponse([messageStart(MODEL), sseEvent('error', { type: 'error', error: { type: 'overloaded_error' } })]),
      limit,
      expected,
    ).catch((e: unknown) => e);
    expect((rejected as ModelRejectedError).code).toBe('PROVIDER_ERROR_OVERLOADED_ERROR');
    const early = await streamedReply(sseResponse([messageStart(MODEL), ping()]), limit, expected).catch(
      (e: unknown) => e,
    );
    limit.dispose();
    expect(early).toBeInstanceOf(ModelOutcomeUnknownError);
    expect((early as ModelOutcomeUnknownError).code).toBe('STREAM_ENDED_EARLY');
  });

  it('is an unreadable answer for a malformed event and for a too large one', async () => {
    const limit = live();
    expect(await streamedReply(sseResponse(['data: nope\n\n']), limit, expected)).toMatchObject({
      answer: { kind: 'unreadable', code: 'STREAM_EVENT_NOT_JSON', detail: 'nope' },
    });
    expect(
      await streamedReply(sseResponse([messageStart(MODEL), ...textBlock(0, ['x'.repeat(5_000)])]), limit, expected),
    ).toEqual({
      usage: { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null },
      answer: { kind: 'unreadable', code: 'REPLY_TOO_LARGE' },
    });
    limit.dispose();
  });
});
