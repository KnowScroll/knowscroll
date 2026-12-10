import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { Readable } from 'node:stream';
import { assertOutsideTransaction } from '../../../../infrastructure/postgres/transaction-marker.js';
import { z } from 'zod';
import { CutroomV2JobSchema } from '../../domain/cutroom-v2/result.js';
import type { CutroomV2Client, Lookup, PostAnswer } from '../../application/cutroom-v2/ports.js';

/** The POST's own timeout. `follow` leaves a dispatch younger than this plus a margin alone (`POST_TIMEOUT_MS + DISPATCH_MARGIN_MS`). */
export const POST_TIMEOUT_MS = 10_000;
export const DISPATCH_MARGIN_MS = 20_000;
const JSON_TIMEOUT_MS = 10_000;
/** The whole copy of one cut: a 64 MiB file over loopback takes seconds; this only stops a stalled server. */
const MP4_TIMEOUT_MS = 10 * 60_000;
/** A result is read up to here; a longer answer is cut, and the caller refuses it as too large. */
const MAX_BODY_BYTES = 1_048_576;

export interface CutroomV2ClientSettings {
  /** Plain http on loopback, as `readCutroomV2Config` checks. */
  readonly origin: string;
  /** Sent only as the Bearer token; never logged, never part of an error. */
  readonly token: string;
  readonly timeoutMs?: number;
  readonly postTimeoutMs?: number;
}

const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const unknown = { kind: 'unknown' } as const;
const absent = { kind: 'absent' } as const;
const unreachable = { kind: 'unreachable' } as const;

/**
 * Client of cutroom-v2's API: health, a job by request id or id, its result and its selected cut, and the one write, `POST /reels`
 * (`order`, sent once with no retry; there is no cancel). A 404 is "not there"; every other failure (network, timeout, 401, 5xx, an
 * answer that is not the contract's shape) is "not reachable", which never settles a question.
 */
export function cutroomV2Client(settings: CutroomV2ClientSettings): CutroomV2Client {
  const origin = new URL(settings.origin);
  async function get(path: string, timeoutMs: number): Promise<{ response: Response; end: () => void } | undefined> {
    assertOutsideTransaction('cutroom-v2.read');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      // eslint-disable-next-line no-restricted-globals -- Reviewed GET-only loopback cutroom-v2 read adapter, never a model or paid endpoint.
      const response = await fetch(new URL(path, origin), {
        method: 'GET',
        redirect: 'error',
        headers: { authorization: `Bearer ${settings.token}` },
        signal: controller.signal,
      });
      return { response, end: () => clearTimeout(timer) };
    } catch {
      clearTimeout(timer);
      return undefined;
    }
  }
  async function bodyOf(path: string): Promise<Lookup<string>> {
    const got = await get(path, settings.timeoutMs ?? JSON_TIMEOUT_MS);
    if (got === undefined) return unreachable;
    try {
      if (got.response.status === 404) return absent;
      if (!got.response.ok || got.response.body === null) return unreachable;
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of got.response.body) {
        chunks.push(Buffer.from(chunk));
        length += chunk.length;
        if (length > MAX_BODY_BYTES) break;
      }
      return { kind: 'found', value: Buffer.concat(chunks).toString('utf8') };
    } catch {
      return unreachable;
    } finally {
      got.end();
    }
  }
  async function jobOf(path: string) {
    const answered = await bodyOf(path);
    if (answered.kind !== 'found') return answered;
    try {
      const job = CutroomV2JobSchema.safeParse(JSON.parse(answered.value));
      return job.success ? ({ kind: 'found', value: job.data } as const) : unreachable;
    } catch {
      return unreachable;
    }
  }
  const id = (value: string) => encodeURIComponent(value);
  /** The one write: the stored bytes, once. Only a clear answer settles anything; a timeout, a dropped connection or a 5xx does not. */
  async function post(bytes: string): Promise<PostAnswer> {
    assertOutsideTransaction('cutroom-v2.order');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), settings.postTimeoutMs ?? POST_TIMEOUT_MS);
    try {
      // eslint-disable-next-line no-restricted-globals -- Reviewed loopback cutroom-v2 order adapter: one POST of stored bytes, never a model or paid-provider endpoint.
      const response = await fetch(new URL('/reels', origin), {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: `Bearer ${settings.token}`, 'content-type': 'application/json' },
        body: bytes,
        signal: controller.signal,
      });
      const status = response.status;
      if (status === 200 || status === 202) {
        const parsed = z
          .looseObject({ id: z.string().regex(JOB_ID) })
          .safeParse(await response.json().catch(() => undefined));
        return parsed.success ? { kind: 'accepted', jobId: parsed.data.id } : unknown;
      }
      await response.body?.cancel().catch(() => undefined);
      if (status === 409) return { kind: 'refused', code: 'request_conflict' };
      if (status === 401 || status === 403) return { kind: 'refused', code: 'unauthorized' };
      if (status === 400) return { kind: 'refused', code: 'bad_request' };
      if (status >= 400 && status < 500 && status !== 408 && status !== 429)
        return { kind: 'refused', code: `http_${status}` };
      return unknown;
    } catch {
      return unknown;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    order: post,
    async health() {
      const got = await get('/health', JSON_TIMEOUT_MS);
      if (got === undefined) return false;
      got.end();
      await got.response.body?.cancel().catch(() => undefined);
      return got.response.ok;
    },
    byRequest: (requestId) => jobOf(`/reels/by-request/${id(requestId)}`),
    job: (jobId) => jobOf(`/reels/${id(jobId)}`),
    async result(jobId) {
      const answered = await bodyOf(`/reels/${id(jobId)}/result`);
      return answered.kind === 'found' ? { kind: 'found', value: { body: answered.value } } : answered;
    },
    async openMp4(jobId) {
      const got = await get(`/reels/${id(jobId)}/reel.mp4`, MP4_TIMEOUT_MS);
      if (got === undefined) return unreachable;
      const { response, end } = got;
      if (response.status === 404) {
        end();
        await response.body?.cancel().catch(() => undefined);
        return absent;
      }
      if (!response.ok || response.body === null) {
        end();
        await response.body?.cancel().catch(() => undefined);
        return unreachable;
      }
      const stream = Readable.fromWeb(response.body as WebReadableStream);
      stream.once('close', end);
      return { kind: 'found', value: { bytes: stream, close: () => void stream.destroy() } };
    },
  };
}
