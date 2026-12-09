import { describe, expect, it, vi } from 'vitest';
import { runMarkedTransaction } from '../postgres/transaction-marker.js';
import { MAX_QUERY_LENGTH, MAX_SEARCH_RESULTS, SERPER_SEARCH_URL, serperSearch } from './serper.js';

const KEY = 'test-serper-key-0123456789abcdef0123';

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

function searchWith(respond: (call: { url: string; init: RequestInit }) => Promise<Response> | Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = vi.fn((url: string, init?: RequestInit) => {
    const call = { url, init: init ?? {} };
    calls.push(call);
    return Promise.resolve(respond(call));
  }) as unknown as typeof fetch;
  return { calls, search: serperSearch({ apiKey: KEY, timeoutMs: 200, fetch: fakeFetch }) };
}

describe('the Serper search', () => {
  it('sends one POST with the key in X-API-KEY and a JSON body, follows no redirect, and keeps titles, addresses and positions only', async () => {
    const { calls, search } = searchWith(() =>
      answer({
        searchParameters: { q: 'ignored' },
        organic: [
          { title: 'Tide - Wikipedia', link: 'https://en.wikipedia.org/wiki/Tide', snippet: 'never kept', position: 1 },
          { title: 'Tidal power', link: 'https://en.wikipedia.org/wiki/Tidal_power', position: 2, date: 'x' },
        ],
        peopleAlsoAsk: [{ question: 'never kept' }],
      }),
    );
    const outcome = await search('site:en.wikipedia.org tides');
    expect(outcome).toEqual({
      kind: 'ok',
      results: [
        { title: 'Tide - Wikipedia', link: 'https://en.wikipedia.org/wiki/Tide', position: 1 },
        { title: 'Tidal power', link: 'https://en.wikipedia.org/wiki/Tidal_power', position: 2 },
      ],
    });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(SERPER_SEARCH_URL);
    expect(call.url).toBe('https://google.serper.dev/search');
    expect(call.init.method).toBe('POST');
    expect(call.init.redirect).toBe('manual');
    expect(call.init.headers).toEqual({ 'content-type': 'application/json', 'x-api-key': KEY });
    expect(JSON.parse(call.init.body as string)).toEqual({
      q: 'site:en.wikipedia.org tides',
      num: MAX_SEARCH_RESULTS,
    });
    expect(JSON.stringify(outcome)).not.toContain('never kept');
    expect(JSON.stringify(outcome)).not.toContain(KEY);
  });

  it('keeps at most ten results, skips entries without an address and numbers a missing position by order', async () => {
    const organic = [
      { title: 'no link' },
      null,
      ...Array.from({ length: 14 }, (_, n) => ({
        title: `T${String(n)}`,
        link: `https://en.wikipedia.org/wiki/T${String(n)}`,
      })),
    ];
    const { search } = searchWith(() => answer({ organic }));
    const outcome = await search('q');
    expect(outcome.kind).toBe('ok');
    if (outcome.kind !== 'ok') return;
    expect(outcome.results).toHaveLength(MAX_SEARCH_RESULTS);
    expect(outcome.results.map((result) => result.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(outcome.results[0]?.link).toBe('https://en.wikipedia.org/wiki/T0');
  });

  it('is an answer with no results when the organic list is empty, and keeps the shape a real call answered with (#895)', async () => {
    const { search } = searchWith(() =>
      answer({
        searchParameters: { q: 'site:en.wikipedia.org ocean tides', type: 'search', num: 5, engine: 'google' },
        organic: [
          {
            title: 'Tide - Wikipedia',
            link: 'https://en.wikipedia.org/wiki/Tide',
            snippet: 'never kept',
            displayedLink: 'https://en.wikipedia.org › wiki › Tide',
            position: 1,
          },
        ],
        credits: 1,
      }),
    );
    expect(await search('q')).toEqual({
      kind: 'ok',
      results: [{ title: 'Tide - Wikipedia', link: 'https://en.wikipedia.org/wiki/Tide', position: 1 }],
    });
    const empty = searchWith(() => answer({ searchParameters: { q: 'x' }, organic: [], credits: 1 }));
    expect(await empty.search('q')).toEqual({ kind: 'ok', results: [] });
  });

  it.each([
    [401, 'key_rejected'],
    [403, 'key_rejected'],
    [429, 'rate_limited'],
    [400, 'request_refused'],
    [404, 'request_refused'],
    [500, 'server_error'],
    [503, 'server_error'],
    [302, 'redirect_refused'],
  ])('answers HTTP %i conclusively as %s and sends nothing again', async (status, code) => {
    const { calls, search } = searchWith(() => answer({ message: `never read, never kept ${KEY}` }, status));
    const outcome = await search('q');
    expect(outcome).toEqual({ kind: 'failed', code, status });
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(outcome)).not.toContain(KEY);
  });

  it.each([502, 504])('leaves HTTP %i unknown: the request may have been served', async (status) => {
    const { calls, search } = searchWith(() => answer('', status));
    expect(await search('q')).toEqual({ kind: 'unknown', code: 'gateway_timeout', status });
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['not json', 'not json'],
    ['a JSON array', '[1]'],
    ['a JSON string', '"x"'],
    ['null', 'null'],
    ['organic that is not a list', '{"organic":{"a":1}}'],
    ['an object without an organic list', '{"searchParameters":{"q":"x"},"credits":1}'],
    ['an empty object', '{}'],
    ['a null organic list', '{"organic":null}'],
    ['an empty body', ''],
  ])('refuses %s as a malformed response', async (_name, body) => {
    const { search } = searchWith(() => answer(body));
    expect(await search('q')).toEqual({ kind: 'failed', code: 'malformed_response', status: 200 });
  });

  it('refuses a response that declares, or streams, more than it may', async () => {
    const declared = searchWith(() => answer({ organic: [] }, 200, { 'content-length': String(10 * 1024 * 1024) }));
    expect(await declared.search('q')).toEqual({ kind: 'failed', code: 'malformed_response', status: 200 });
    const streamed = searchWith(() => answer(`{"organic":[],"pad":"${'x'.repeat(600 * 1024)}"}`));
    expect(await streamed.search('q')).toEqual({ kind: 'failed', code: 'malformed_response', status: 200 });
    const notUtf8 = searchWith(() => new Response(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]), { status: 200 }));
    expect(await notUtf8.search('q')).toEqual({ kind: 'failed', code: 'malformed_response', status: 200 });
  });

  it('is unknown, never retried, when the request fails after it was built or the time runs out', async () => {
    const reset = serperSearch({
      apiKey: KEY,
      timeoutMs: 200,
      fetch: vi.fn(() => Promise.reject(new Error(`socket hang up ${KEY}`))),
    });
    const outcome = await reset('q');
    expect(outcome).toEqual({ kind: 'unknown', code: 'network_error' });
    expect(JSON.stringify(outcome)).not.toContain(KEY);

    const slowFetch = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ) as unknown as typeof fetch;
    const slow = serperSearch({ apiKey: KEY, timeoutMs: 20, fetch: slowFetch });
    expect(await slow('q')).toEqual({ kind: 'unknown', code: 'timeout' });
    expect(slowFetch).toHaveBeenCalledTimes(1);
  });

  it('is unknown when the body breaks off after the answer started', async () => {
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    });
    const { calls, search } = searchWith(() => new Response(broken, { status: 200 }));
    expect(await search('q')).toEqual({ kind: 'unknown', code: 'interrupted_read', status: 200 });
    expect(calls).toHaveLength(1);
  });

  it('refuses an empty or over-long query before anything is sent', async () => {
    const { calls, search } = searchWith(() => answer({ organic: [] }));
    expect(await search('   ')).toEqual({ kind: 'failed', code: 'query_refused' });
    expect(await search('x'.repeat(MAX_QUERY_LENGTH + 1))).toEqual({ kind: 'failed', code: 'query_refused' });
    expect(calls).toHaveLength(0);
  });

  it('refuses to run inside a database transaction and sends nothing', async () => {
    const { calls, search } = searchWith(() => answer({ organic: [] }));
    const outcome = await runMarkedTransaction('test', () => search('q'));
    expect(outcome).toEqual({ kind: 'failed', code: 'refused_in_transaction' });
    expect(calls).toHaveLength(0);
  });
});
