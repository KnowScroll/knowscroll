import type { ReportedUsage } from '../../domain/budgets.js';
import { ModelOutcomeUnknownError, ModelRejectedError, type ModelReply } from '../../application/ports.js';
import { parseMessagesReply, parseUsage, providerErrorCode } from './reply.js';
import { interruptionCode, type StreamDeadline } from './transport.js';

/**
 * A streamed Messages answer (D-485), read from the server-sent events that the Anthropic API and MiniMax's Anthropic-compatible route
 * both send for `"stream": true`. The events are assembled into the very body a non-streaming call returns, and that body goes through
 * `parseMessagesReply`: the model check (D-031), the thinking framing, the stop reason, the usage and the remote id are read in one place.
 *
 * Event shapes, from the Anthropic streaming reference (the `claude-api` skill's raw-HTTP streaming example and its latency probe):
 * `message_start` (`message`: id, model, usage), `content_block_start` (`index`, `content_block`), `content_block_delta` (`index`, `delta`:
 * `text_delta` with `text`, `thinking_delta` with `thinking`, `signature_delta`, `input_json_delta`), `content_block_stop`, `message_delta`
 * (`delta.stop_reason`, cumulative `usage`), `message_stop`, `ping` and `error` (`error.type`). A new event type is ignored. MiniMax's page
 * documents `stream` as supported and shows `content_block_start`/`content_block_delta` only; the first real answer shows whether its
 * `message_start` carries `model` (an answer with none is a `MODEL_MISMATCH`, never guessed).
 */

/** The most bytes of an event stream read: events carry far more bytes than the answer's text (each delta has its own framing). */
export const MAX_STREAM_WIRE_BYTES = 16 * 1024 * 1024;
/** The most bytes of one unfinished line held. */
const MAX_LINE_BYTES = 1_048_576;
/** The most blocks an answer may carry. */
const MAX_BLOCKS = 256;
/** How much of an offending event is kept for diagnostics. */
const MAX_DETAIL_CHARS = 2_000;

const decoder = new TextDecoder('utf-8', { fatal: false });
const encoder = new TextEncoder();

function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** What reading the events ended in. A read that failed (a cut connection, a limit that fired) is thrown, not returned. */
export type StreamResult =
  | { readonly kind: 'message'; readonly body: string }
  | { readonly kind: 'too_large' }
  | { readonly kind: 'error'; readonly code: string; readonly usage: ReportedUsage }
  | { readonly kind: 'malformed'; readonly code: string; readonly detail: string; readonly usage: ReportedUsage }
  | { readonly kind: 'incomplete' };

interface Assembly {
  id: unknown;
  model: unknown;
  stopReason: unknown;
  baseResp: unknown;
  usage: Record<string, unknown>;
  readonly blocks: Map<number, { type: string; text: string }>;
  textBytes: number;
}

/** Later counts replace earlier ones (`message_delta` usage is cumulative); a nested details object is merged. */
function mergeUsage(into: Record<string, unknown>, incoming: unknown): void {
  const usage = record(incoming);
  if (usage === undefined) return;
  for (const [key, value] of Object.entries(usage)) {
    if (typeof value === 'number') into[key] = value;
    else if (key === 'output_tokens_details' && record(value) !== undefined)
      into[key] = { ...record(into[key]), ...record(value) };
  }
}

/** The assembled body in the shape a non-streaming call returns: `text` blocks only (thinking is never kept). */
function assembledBody(state: Assembly): string {
  const content = [...state.blocks.entries()]
    .sort(([a], [b]) => a - b)
    .filter(([, block]) => block.type === 'text')
    .map(([, block]) => ({ type: 'text', text: block.text }));
  return JSON.stringify({
    id: state.id,
    type: 'message',
    role: 'assistant',
    model: state.model,
    content,
    stop_reason: state.stopReason,
    usage: state.usage,
    ...(state.baseResp === undefined ? {} : { base_resp: state.baseResp }),
  });
}

type Step = { readonly done: StreamResult } | 'stop' | undefined;

/** Applies one event. `'stop'` is `message_stop`; a `done` is the end of the read before it. */
function apply(
  state: Assembly,
  payload: Readonly<Record<string, unknown>>,
  eventName: string | undefined,
  maxText: number,
): Step {
  const type = typeof payload['type'] === 'string' ? payload['type'] : eventName;
  const baseStatus = record(payload['base_resp'])?.['status_code'];
  if (type === 'error' || (typeof baseStatus === 'number' && baseStatus !== 0))
    return {
      done: {
        kind: 'error',
        code: `PROVIDER_ERROR_${providerErrorCode(payload) ?? 'UNSPECIFIED'}`,
        usage: parseUsage(state.usage),
      },
    };
  switch (type) {
    case 'message_start': {
      const message = record(payload['message']);
      state.id = message?.['id'];
      state.model = message?.['model'];
      state.baseResp = message?.['base_resp'];
      mergeUsage(state.usage, message?.['usage']);
      return undefined;
    }
    case 'content_block_start': {
      const index = payload['index'];
      const block = record(payload['content_block']);
      if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= MAX_BLOCKS ||
        block === undefined
      )
        return undefined;
      const initial = block['type'] === 'text' && typeof block['text'] === 'string' ? block['text'] : '';
      state.textBytes += encoder.encode(initial).byteLength;
      if (state.textBytes > maxText) return { done: { kind: 'too_large' } };
      state.blocks.set(index, { type: typeof block['type'] === 'string' ? block['type'] : 'unknown', text: initial });
      return undefined;
    }
    case 'content_block_delta': {
      const index = payload['index'];
      const delta = record(payload['delta']);
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= MAX_BLOCKS) return undefined;
      if (delta?.['type'] !== 'text_delta' || typeof delta['text'] !== 'string') return undefined;
      // A text delta for a block never announced is taken as a text block: only the delta's own type says what it is.
      const block = state.blocks.get(index) ?? { type: 'text', text: '' };
      state.blocks.set(index, block);
      if (block.type !== 'text') return undefined;
      state.textBytes += encoder.encode(delta['text']).byteLength;
      if (state.textBytes > maxText) return { done: { kind: 'too_large' } };
      block.text += delta['text'];
      return undefined;
    }
    case 'message_delta': {
      const stopReason = record(payload['delta'])?.['stop_reason'];
      if (stopReason !== undefined) state.stopReason = stopReason;
      mergeUsage(state.usage, payload['usage']);
      return undefined;
    }
    case 'message_stop':
      return 'stop';
    case undefined:
    default:
      return undefined;
  }
}

class StreamAborted extends Error {
  override readonly name = 'StreamAborted';
}

export interface ReadStreamOptions {
  /** The most bytes of answer text kept. */
  readonly maxReplyBytes: number;
  /** The call's signal: aborting it ends a read that is waiting. */
  readonly signal: AbortSignal;
  /** Called on every chunk read, a keep-alive too: the idle limit starts again. */
  readonly onChunk: () => void;
}

/**
 * Reads the events of a 200 response to its `message_stop`. Throws when the read fails (a reset, the signal aborting, a limit firing);
 * returns `incomplete` when the body ended cleanly without a `message_stop`, `too_large` past a bound, `error` for an error event
 * (a conclusive provider answer) and `malformed` for an event that is not a JSON object.
 */
export async function readMessagesStream(response: Response, options: ReadStreamOptions): Promise<StreamResult> {
  const reader = response.body?.getReader();
  if (reader === undefined) return { kind: 'incomplete' };
  const state: Assembly = {
    id: undefined,
    model: undefined,
    stopReason: undefined,
    baseResp: undefined,
    usage: {},
    blocks: new Map(),
    textBytes: 0,
  };
  let abortListener: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    if (options.signal.aborted) reject(new StreamAborted('aborted'));
    abortListener = () => {
      reject(new StreamAborted('aborted'));
    };
    options.signal.addEventListener('abort', abortListener, { once: true });
  });
  aborted.catch(() => undefined);
  let buffer = '';
  let dataLines: string[] = [];
  let eventName: string | undefined;
  let wire = 0;
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) return { kind: 'incomplete' };
      options.onChunk();
      wire += value.byteLength;
      if (wire > MAX_STREAM_WIRE_BYTES) return { kind: 'too_large' };
      buffer += decoder.decode(value, { stream: true });
      for (;;) {
        const newline = buffer.indexOf('\n');
        if (newline < 0) break;
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line === '') {
          if (dataLines.length === 0) {
            eventName = undefined;
            continue;
          }
          const data = dataLines.join('\n');
          const name = eventName;
          dataLines = [];
          eventName = undefined;
          let payload: Readonly<Record<string, unknown>> | undefined;
          try {
            payload = record(JSON.parse(data));
          } catch {
            payload = undefined;
          }
          if (payload === undefined)
            return {
              kind: 'malformed',
              code: 'STREAM_EVENT_NOT_JSON',
              detail: data.slice(0, MAX_DETAIL_CHARS),
              usage: parseUsage(state.usage),
            };
          const step = apply(state, payload, name, options.maxReplyBytes);
          if (step === 'stop') {
            return { kind: 'message', body: assembledBody(state) };
          }
          if (step !== undefined) return step.done;
          continue;
        }
        if (line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        const content = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
        if (field === 'event') eventName = content;
        else if (field === 'data') dataLines.push(content);
      }
      if (buffer.length > MAX_LINE_BYTES) return { kind: 'too_large' };
    }
  } finally {
    if (abortListener !== undefined) options.signal.removeEventListener('abort', abortListener);
    // Closing the body frees the connection, whatever ended the read (a `message_stop`, a bound, a limit).
    await reader.cancel().catch(() => undefined);
  }
}

const NO_USAGE: ReportedUsage = { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null };

/**
 * The reply of a streamed call, in the shape a non-streamed one has. The request has left: a limit that fires, a cut connection or a
 * body that ends before `message_stop` is `ModelOutcomeUnknownError` (it may have been paid for; never resent, D-031); an error event is a
 * conclusive rejection with the usage the stream had reported.
 */
export async function streamedReply(
  response: Response,
  limit: StreamDeadline,
  options: { readonly maxReplyBytes: number; readonly expectedModel: string | readonly string[] },
): Promise<ModelReply> {
  let result: StreamResult;
  try {
    result = await readMessagesStream(response, {
      maxReplyBytes: options.maxReplyBytes,
      signal: limit.signal,
      onChunk: () => {
        limit.touch();
      },
    });
  } catch {
    throw new ModelOutcomeUnknownError(interruptionCode(limit, 'BODY_READ_INTERRUPTED'));
  }
  switch (result.kind) {
    case 'too_large':
      return { usage: NO_USAGE, answer: { kind: 'unreadable', code: 'REPLY_TOO_LARGE' } };
    case 'incomplete':
      throw new ModelOutcomeUnknownError(interruptionCode(limit, 'STREAM_ENDED_EARLY'));
    case 'error':
      throw new ModelRejectedError(result.code, result.usage);
    case 'malformed':
      return { usage: result.usage, answer: { kind: 'unreadable', code: result.code, detail: result.detail } };
    case 'message': {
      const parsed = parseMessagesReply(result.body, options.expectedModel);
      if (parsed.kind === 'rejected') throw new ModelRejectedError(parsed.code, parsed.usage);
      return parsed.reply;
    }
  }
}
