# Public research pages

Scroll production uses this adapter to turn an approved public page into bounded, inert source
passages before asking a model to write. The [production use case](../../modules/content/production/produce.ts)
and the [v3 writer spike](../../modules/content/production/spike-v3/run.ts) call
[fetchResearchPage](public-pages.ts); it must run outside a database transaction.

The URL policy allows only individually reviewed HTTPS hosts and paths. It rejects credentials,
query strings, fragments and non-default ports before DNS. Every redirect is checked again;
DNS answers must all be public addresses. A host on the list does not authorize fetching any
private address it resolves to. Code bounds redirects and response bytes, accepts supported
content types and extracts text without executing scripts.

For example, a URL with `?token=example` is refused as `url_parameters_refused`; it is not retried
with its parameters removed. `ResearchRefusal.code` explains the failure without logging source
text or credentials. Callers decide whether production can continue; a failed fetch is never
replaced with invented source material.

The returned page carries its policy version, URL, retrieval time, content hash and stable
passage identities. This is production source material, not personal encounter evidence. The
adapter has no tables, jobs or personal erasure store of its own.

The link reader (`extractResearchLinks`, `fetchResearchWithLinks`, #674, D-422) reads the links of a page's prose paragraphs, in order, for topic growth: the same body the passages
are read from (navigation, footer, reference lists and footnote markers are excluded), each link made absolute against the page, without its fragment or a trailing slash, and kept only
if the URL rule above allows it (a host that is not on the reviewed list, a credential, a port or a query makes it disappear), it names an article (on Wikipedia `/wiki/<Title>` with
no namespace, never the main page; any other host any path below its root) and it is not the page itself, at most 300. Nothing is fetched or executed by it; the fetch that returns the
links is the same fetch, with the same DNS, redirect and size checks, that returns the passages.

## Web search (`serper.ts`, #895)

`serperSearch(options)` is the one adapter for web search, used by the gap loop and the operator's `content find-pages` to find pages to fetch: exactly one `POST` to Serper's search endpoint with the key in
`X-API-KEY`, no retry, no redirect following, at most 512 KiB of response, the whole exchange under one timeout. It returns an outcome that is never an exception: `ok` with the organic results'
titles, addresses and positions (the snippet is dropped here, because a search snippet is never evidence), `failed` with a code (`key_rejected`, `rate_limited`, `request_refused`, `server_error`,
`redirect_refused`, `malformed_response`, `query_refused`, `refused_in_transaction`) and the HTTP status, or `unknown` (`timeout`, `network_error`, `gateway_timeout`, `interrupted_read`) when the request
may have been served: the caller records it and never retries it. The key is only ever in the one header; no message, outcome or log carries it. It refuses to run inside a database transaction
(`assertOutsideTransaction`). It adds no host: the research host list above decides what may be fetched, and a result off the list is dropped by the caller. Its ledger, cap and use are Content's
(`modules/content/README.md`, "Finding new pages by web search"). The endpoint, header, body (`q` and `num`) and answer shape were confirmed by one real call the coordinator made on 9 Dec 2026 (HTTP 200, top-level keys `credits`, `organic` and `searchParameters`, organic items with `displayedLink`, `link`, `position`, `snippet` and `title`); this adapter has not made a real call itself yet. A 2xx body without an `organic` list is `malformed_response` (an empty list is a real "no results").

Run `pnpm --filter @knowscroll/backend exec vitest run src/infrastructure/research` from the root.
Authored network fixtures cover refused URLs and addresses, redirects, limits and extraction, and a fake `fetch` covers the search adapter;
they make no live network calls and do not verify that an upstream page remains available.
