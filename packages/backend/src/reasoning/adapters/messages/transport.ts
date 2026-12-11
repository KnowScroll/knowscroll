/**
 * What every Messages-route transport (MiniMax, Anthropic) shares: which connection failures mean nothing left the machine, a bounded body read
 * and a deadline joined to the caller's signal. No transport retries; the attempt ledger decides whether to send again.
 * A role may opt into a streamed answer (`stream.ts`); its deadline is an idle limit plus an overall ceiling (`streamDeadline`).
 */

/** Connection failures that happen before any request byte can have reached the provider. */
export const notSentCodes: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

/** The first `code` in an error's cause chain (undici puts it on `cause`). */
export function errorCode(error: unknown, depth = 0): string | undefined {
  if (typeof error !== 'object' || error === null || depth > 4) return undefined;
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code)) return code;
  return errorCode((error as { cause?: unknown }).cause, depth + 1);
}

export class ReplyTooLargeError extends Error {
  override readonly name = 'ReplyTooLargeError';
}

/** Reads at most `limit` bytes of a body; cancels the stream and throws `ReplyTooLargeError` beyond it. */
export async function readBounded(response: Response, limit: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new ReplyTooLargeError('reply exceeds its bound');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Discards a body without reading more than a little of it. */
export async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

/** A deadline and the caller's signal, combined; `timedOut` tells which one fired. */
export interface Deadline {
  readonly signal: AbortSignal;
  timedOut(): boolean;
  callerAborted(): boolean;
  dispose(): void;
}

export function deadline(signal: AbortSignal, timeoutMs: number): Deadline {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    callerAborted: () => signal.aborted,
    dispose() {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    },
  };
}

/** The two limits of a streamed call (D-485). Both are settings with bounds in `infrastructure/config`. */
export interface StreamSettings {
  /** The call is abandoned when no byte (an event or a keep-alive) has arrived for this long. Below undici's own 300 s body timeout. */
  readonly idleTimeoutMs: number;
  /** The call is abandoned this long after it was dispatched, whatever arrives. */
  readonly ceilingMs: number;
}

/** A `Deadline` with an idle limit that every arriving byte resets, and an overall ceiling that nothing resets. */
export interface StreamDeadline extends Deadline {
  /** Call on every chunk (and once when the response headers arrive): the idle limit starts again. */
  touch(): void;
  /** Which limit fired, if one did. */
  expiry(): 'idle' | 'ceiling' | undefined;
}

export function streamDeadline(signal: AbortSignal, settings: StreamSettings): StreamDeadline {
  const controller = new AbortController();
  let expired: 'idle' | 'ceiling' | undefined;
  const expire = (which: 'idle' | 'ceiling') => {
    if (expired !== undefined) return;
    expired = which;
    controller.abort();
  };
  const ceiling = setTimeout(() => {
    expire('ceiling');
  }, settings.ceilingMs);
  let idle = setTimeout(() => {
    expire('idle');
  }, settings.idleTimeoutMs);
  const onAbort = () => controller.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    timedOut: () => expired !== undefined,
    expiry: () => expired,
    callerAborted: () => signal.aborted,
    touch() {
      if (expired !== undefined) return;
      clearTimeout(idle);
      idle = setTimeout(() => {
        expire('idle');
      }, settings.idleTimeoutMs);
    },
    dispose() {
      clearTimeout(ceiling);
      clearTimeout(idle);
      signal.removeEventListener('abort', onAbort);
    },
  };
}

export function isStreamDeadline(limit: Deadline): limit is StreamDeadline {
  return 'touch' in limit;
}

/**
 * The outcome code for a call whose request left and that then failed to finish: the limit that fired (a streamed call names which),
 * the caller's own abort, or `fallback`.
 */
export function interruptionCode(limit: Deadline, fallback: string): string {
  if (limit.timedOut()) {
    const which = isStreamDeadline(limit) ? limit.expiry() : undefined;
    return which === 'idle'
      ? 'STREAM_IDLE_TIMEOUT'
      : which === 'ceiling'
        ? 'STREAM_CEILING_TIMEOUT'
        : 'TIMEOUT_AFTER_DISPATCH';
  }
  return limit.callerAborted() ? 'ABORTED_AFTER_DISPATCH' : fallback;
}

/** Whether a 200 answer is a plain JSON body: a server that ignored `stream: true` answers so, and that answer is read as it always was. */
export function isJsonResponse(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json');
}
