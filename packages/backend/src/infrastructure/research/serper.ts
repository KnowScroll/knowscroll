import { assertOutsideTransaction } from '../postgres/transaction-marker.js';

/** Serper's web search: one `POST` with the key in `X-API-KEY` and a JSON body, answered by JSON with an `organic` list. */
export const SERPER_SEARCH_URL = 'https://google.serper.dev/search';

/** A search answer carries ten results and a few blocks beside them; anything near this size is not one. */
const MAX_RESPONSE_BYTES = 512 * 1024;
/** How many organic results one search may give: what code asks for, and the most it keeps. */
export const MAX_SEARCH_RESULTS = 10;
/** The longest query code sends. A query is built by code from catalogue labels, never from a person's words. */
export const MAX_QUERY_LENGTH = 300;

/**
 * One organic result: the title, the address and the place in the list. The snippet is not kept: a search snippet is never evidence,
 * and only a page code fetched and froze may be cited.
 */
export interface SearchResult {
  readonly title: string;
  readonly link: string;
  readonly position: number;
}

/** Why a search conclusively did not give results. A code only: never the provider's message, a header or the key. */
export type SearchFailure =
  /** The call ran inside a database transaction: nothing was sent. */
  | 'refused_in_transaction'
  /** The query was empty or longer than {@link MAX_QUERY_LENGTH}: nothing was sent. */
  | 'query_refused'
  /** 401 or 403: Serper does not accept the key. */
  | 'key_rejected'
  /** 429: Serper says too many requests. */
  | 'rate_limited'
  /** Another 4xx (a bad request, or no credits left). */
  | 'request_refused'
  /** A 5xx other than 502 and 504. */
  | 'server_error'
  /** A 3xx: redirects are never followed. */
  | 'redirect_refused'
  /** A 2xx whose body was not the answer of a search, or was too large. */
  | 'malformed_response'
  /** Any other status. */
  | 'http_error';

/** Why a search may or may not have been performed: the request left, and nothing says what became of it. */
export type SearchUnknown = 'timeout' | 'network_error' | 'gateway_timeout' | 'interrupted_read';

/**
 * What one search came to. `failed` is conclusive: the request was refused or answered with an error. `unknown` is not: the request may have
 * been served, and a credit spent, so a caller never retries it.
 */
export type SearchOutcome =
  | { readonly kind: 'ok'; readonly results: readonly SearchResult[] }
  | { readonly kind: 'failed'; readonly code: SearchFailure; readonly status?: number }
  | { readonly kind: 'unknown'; readonly code: SearchUnknown; readonly status?: number };

/** One web search: a query in, an outcome out. Never throws. */
export type WebSearch = (query: string) => Promise<SearchOutcome>;

export interface SerperOptions {
  /** A credential: passed only in the `X-API-KEY` header of the one request. Never in a message, an outcome or a log. */
  readonly apiKey: string;
  /** Covers the whole exchange, response body included. */
  readonly timeoutMs: number;
  /** Test seam only; the composition root never passes it. */
  readonly fetch?: typeof fetch;
  /** Test seam only; the composition root never passes it. */
  readonly url?: string;
}

/** Reads at most {@link MAX_RESPONSE_BYTES}; `undefined` for a larger or non-UTF-8 body. */
async function readBounded(response: Response): Promise<string | undefined> {
  const declared = response.headers.get('content-length');
  if (declared !== null && /^\d+$/u.test(declared) && Number(declared) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    return undefined;
  }
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    bytes += next.value.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(next.value);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
  } catch {
    return undefined;
  }
}

/** The organic results of a search answer, or `undefined` when the body is not one (no `organic` list). Titles and addresses only; the snippet is dropped here. */
function organicResultsOf(raw: string): readonly SearchResult[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  // A search that found nothing still answers with an `organic` list (empty): a body without one is not the answer of a search.
  const organic = (value as { readonly organic?: unknown }).organic;
  if (!Array.isArray(organic)) return undefined;
  const results: SearchResult[] = [];
  for (const item of organic as readonly unknown[]) {
    if (results.length >= MAX_SEARCH_RESULTS) break;
    const entry = item as { readonly title?: unknown; readonly link?: unknown; readonly position?: unknown } | null;
    if (typeof entry?.link !== 'string' || entry.link === '' || entry.link.length > 2048) continue;
    results.push({
      title: typeof entry.title === 'string' ? entry.title.slice(0, 300) : '',
      link: entry.link,
      position:
        typeof entry.position === 'number' && Number.isInteger(entry.position) && entry.position > 0
          ? entry.position
          : results.length + 1,
    });
  }
  return results;
}

/** What a status that is not a 2xx means, as a code. 502 and 504 are the gateway's, not the provider's answer: they leave the outcome unknown. */
function outcomeOfStatus(status: number): SearchOutcome {
  if (status === 502 || status === 504) return { kind: 'unknown', code: 'gateway_timeout', status };
  if (status >= 300 && status < 400) return { kind: 'failed', code: 'redirect_refused', status };
  if (status === 401 || status === 403) return { kind: 'failed', code: 'key_rejected', status };
  if (status === 429) return { kind: 'failed', code: 'rate_limited', status };
  if (status >= 400 && status < 500) return { kind: 'failed', code: 'request_refused', status };
  if (status >= 500 && status < 600) return { kind: 'failed', code: 'server_error', status };
  return { kind: 'failed', code: 'http_error', status };
}

/**
 * The Serper `WebSearch` (docs/v2/operations/providers-and-secrets.md): exactly one
 * `POST https://google.serper.dev/search` with `X-API-KEY: <key>` and the JSON body `{q, num}`; no retry; no redirect following (a 3xx is a
 * failure); the timeout covers the body; at most 512 KiB of response is read; success only for a 2xx whose JSON body is the answer of a
 * search, of which only the organic results' titles, addresses and positions are kept. Never throws: every outcome is a fixed code, with the
 * HTTP status when one arrived. A request that may have left and has no answer (a timeout, a reset, an interrupted read, a 502 or 504) is
 * `unknown`: the caller records it and never retries it. The key, the query's answer text and the provider's message never leave
 * this function. Refuses to run inside a database transaction.
 *
 * The endpoint, header, body and answer shape were confirmed by one real call the coordinator made on 9 Dec 2026 (`POST https://google.serper.dev/search`,
 * header `X-API-KEY`, a JSON body with `q` and `num`, the very body this sends: HTTP 200, the top-level keys `credits`, `organic` and `searchParameters`, and organic items with
 * `displayedLink`, `link`, `position`, `snippet` and `title`). This adapter has not itself made a call to the provider yet.
 */
export function serperSearch(options: SerperOptions): WebSearch {
  const fetchImplementation = options.fetch ?? fetch;
  const url = options.url ?? SERPER_SEARCH_URL;
  return async (query): Promise<SearchOutcome> => {
    try {
      assertOutsideTransaction('serper');
    } catch {
      return { kind: 'failed', code: 'refused_in_transaction' };
    }
    if (query.trim() === '' || query.length > MAX_QUERY_LENGTH) return { kind: 'failed', code: 'query_refused' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      let response: Response;
      try {
        response = await fetchImplementation(url, {
          method: 'POST',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': options.apiKey },
          body: JSON.stringify({ q: query, num: MAX_SEARCH_RESULTS }),
        });
      } catch {
        return { kind: 'unknown', code: controller.signal.aborted ? 'timeout' : 'network_error' };
      }
      if (response.status < 200 || response.status >= 300) {
        await response.body?.cancel().catch(() => undefined);
        return outcomeOfStatus(response.status);
      }
      let raw: string | undefined;
      try {
        raw = await readBounded(response);
      } catch {
        return {
          kind: 'unknown',
          code: controller.signal.aborted ? 'timeout' : 'interrupted_read',
          status: response.status,
        };
      }
      const results = raw === undefined ? undefined : organicResultsOf(raw);
      if (results === undefined) return { kind: 'failed', code: 'malformed_response', status: response.status };
      return { kind: 'ok', results };
    } finally {
      clearTimeout(timer);
    }
  };
}
