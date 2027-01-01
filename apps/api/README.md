# @knowscroll/api

## Start with a request

A signed-in person's request enters [main.ts](src/main.ts), passes the HTTP guards and reaches a
controller listed in [routes.ts](src/routes.ts). [app.module.ts](src/app.module.ts) supplies its
backend dependencies. Controllers translate outcomes into responses; background work is queued,
not awaited. The [Account deletion walkthrough](../../packages/backend/src/modules/identity/README.md#account-deletion-d-043)
shows the session, scope and receipt boundaries together.

Run `pnpm --filter @knowscroll/api test` from the repository root for controller/unit fixtures.
The [integration suite](../../tests/integration/README.md) exercises the installed API and worker
against disposable PostgreSQL. Read [runtime configuration](../../docs/v2/engineering/runtime-configuration.md)
before starting `dist/main.js`, migrating or using `dist/operator.js`; commands and tests do not
by themselves verify a deployed world.

## Clear exploration

Related: #345.

`POST /v1/privacy/clear-exploration` accepts the Identity-owned durable operation (202);
`POST /v1/privacy/clear-exploration/status` reads its coarse current status. Both use the
ordinary Origin/session/current `X-KS-Scope` pipeline, including during the operation's
barrier, and set private/no-store before body parsing or authentication. Their closed
privacy problem family masks unknown keys, values and numeric issue paths. Historical
acceptance epochs never identify the current authorized scope.

The API only calls start/status. It does not erase data or wait for the worker in an HTTP
request. Start commits the epoch/barrier, lifetime receipt and required fixed pg-boss job
together; the separately registered normal worker performs selective removal and exact-set
accounting. Composition depends on the reviewed durable core in PR #348. Source and installed
Actions fixtures are separate from actual dev/stage privacy acceptance.

## Operator routes (D-044)

Related: #248.

`OperatorController` serves `GET /v1/operator/panels` (the six panels of the Operator screen) and
`GET /v1/operator/journeys/{id}` (one record's timeline). They take the ordinary session and scope pipeline, then
check on every call that the signed-in account is an operator of the world (`KS_OPERATOR_ACCOUNTS`, read from the
account's address now). Anyone else gets the same 404 as an unknown route, and the refusal is logged as a code
(`operator.refused`). The panels and journey routes read the allowlisted `ops` views and change nothing. Module:
`packages/backend/src/modules/operator/README.md`.

The same controller serves the operator's review of held library Scrolls (#780): `GET /v1/operator/review` (the held
revisions), `GET /v1/operator/review/{assetId}/{revision}` (one to read: the stored document, its cover, the passages each
part cites and what the checks said) and `POST …/release` and `POST …/reject` (the review gate's own decisions, as `content
release` and `content reject`). Each answers the same 404 to an account that is not an operator and to a revision that is not
held, and a malformed asset or revision is a 400 only for an operator. The controller calls the Content module's
`OperatorReview` (token `OPERATOR_REVIEW`, wired in `src/modules/content.ts` with `MAY_OPEN` and the world from `API_CONFIG`: only operator worlds review), which checks the operator
itself on every call, and logs `content.review_decided` (recipe key, outcome, revision, a refusal's code) for a decision.
See the content README, "The review gate".
It also serves `GET /v1/operator/reels` (#913): the cutroom-v2 Reel orders with their attempts, cost, verdict, publish and coverage codes and the published Reel, read from the two ledger tables, newest 200 orders first. Read-only; the same 404 for anyone who is not an operator.

## Account: sessions, export and deletion (D-043)

Related: #246.

`AccountController` serves `GET /v1/account/features` (D-436: `{ version: 'account-features.v1', madeToOrder }`, read from this process's `KS_MADE_TO_ORDER_ENABLED`; the one answer the app asks
before it shows a way into "You asked", "What if" or "Another perspective", so the API stays the one source of truth; nothing personal, `private, no-store`), `GET /v1/account/sessions`, `POST /v1/account/sessions/end` and `.../end-others`
(signing out another device; the presented session is refused with 409), `POST /v1/account/exports`,
`GET /v1/account/exports`, `POST /v1/account/exports/link`, and `POST /v1/account/delete`. All take the
ordinary session/scope pipeline. Deletion checks the epoch the person saw, accepts a durable operation (202)
and clears the web cookie with the answer; the API never erases anything or waits for the worker. The two
receipt routes `GET /auth/deletion/{receiptId}` and `POST /auth/deletion/retry`, and the download
`GET /auth/exports/{token}` (`ExportDownloadController`), take no session: deletion ends every session and the
receipt must still be readable, and a download link is the credential (one minute, one use, never cached).
They share a per-client limiter of 120 requests per 15 minutes (`receiptPerClient`; in memory, a flood brake).
Redeeming a sign-in link now stores the coarse device label computed from the `User-Agent`
(`deviceLabelOf`). Verified by `tests/integration/release/account-http.test.ts` against the installed API
and worker.

The HTTP and live-hint API: Nest 12 with the Express adapter, oRPC contract handlers
(`@orpc/nest`), RFC 9457 problem details, and a Socket.IO gateway for revision hints. Entry
points: `dist/main.js` (serve), `dist/migrate.js` (migrate the database, install pg-boss, apply
queue policies) and `dist/operator.js` (dev/stage/ci/local only: `issue-sign-in --email <address>` prints a one-time
sign-in link for a disposable test account, D-007; `content import-editorial --file <path>` admits the authored starter Scroll, D-005). Variables:
`docs/v2/engineering/runtime-configuration.md`.

| File | Role |
|---|---|
| `src/main.ts` | Validate config → pool → pg-boss (producer) → Nest from the composition root → LISTEN relay → listen; stop in reverse |
| `src/app.module.ts` | Composition root: binds every token (database, `withPersonalScope`, job port, callers) and lists controllers and the gateway |
| `src/routes.ts` | Explicit route index (every controller) |
| `src/http/*.controller.ts` | Thin handlers: caller → use case → typed outcome → response or problem |
| `src/http/callers.ts` | The AuthenticatedCaller port (`resolve` from the request's or handshake's headers, and `sessionValid` and `signedIn` for long-lived sockets) and its production adapter over identity's sessions (D-022): authority = account + universe + current epoch, re-read on every request; a web session only as its cookie, a native one only as a bearer token; revoked/expired → nothing (401). The CI-only `test-bearer` adapter (sessions always valid) is refused unless `NODE_ENV=test` in a `ci` or `local` world |
| `src/http/auth.controller.ts` | `/auth/sign-in` (202 for every well-formed address), `/auth/redeem` (web: sets the HttpOnly SameSite=Lax session cookie, origin required; native: the bearer token once; a session the device still presents is revoked: account switch), `/auth/session`, `/auth/sign-out` (revokes and drops the account's sockets, clears the cookie) |
| `src/http/auth-credentials.ts` | Credentials from headers (bearer wins over the cookie), the session cookie's attributes, `originGuard` (cookie-authenticated POST/PUT/PATCH/DELETE must carry `Origin: KS_PUBLIC_ORIGIN`; any foreign `Origin` is refused, 403 `ORIGIN_NOT_ALLOWED`), `noStoreForAuth`, the client address behind Caddy |
| `src/http/auth-rate-limit.ts` | In-process limits of the sign-in routes per client address and per process (the per-address link limit is identity's, in the database) |
| `src/http/scope-guard.ts` | `scopeGuard` admits the caller of every `/v1` route; `featureGate` right after it answers 404 for a route of a feature that this person does not have (D-522, `routeFeatures` in contracts). `main.ts` mounts both with `mountGuards` and cannot mount one alone. An answer that cannot be read is the guard's own error, never a yes |
| `src/http/access.controller.ts` | `GET /v1/account/access` (what the signed-in person may use) and the panel of feature control under `/v1/operator/access`, for members of `admin` only: the operator list of the world does not open it, and it works in every world |
| `src/http/problems.ts` | The one outcome → HTTP mapping: oRPC errors, Nest exceptions and body-parser errors become `application/problem+json`; lock waits, timeouts, deadlocks and serialisation failures become a 503 with `Retry-After`, logged once as `http.retryable_failure` with their code; unexpected errors are logged once and answered with `INTERNAL` |
| `src/http/request-context.ts` | Server-generated request ID (`x-request-id`) and `http.request_completed` with the route template |
| `src/http/visibility.controller.ts` | `GET/POST /v1/social/visibility`, `GET/POST /v1/social/presence/preference`, `GET/POST /v1/social/read-receipts` (the SEEN switch, D-150), `GET/POST /v1/social/typing` (the typing switch, D-507) and `POST /v1/social/visits/read` over `VISIBILITY_USE_CASES`: private/no-store, every answer parsed again and bound to the caller's account and epoch (and a visit answer to the person asked for). A refused visit is the one `unavailable` snapshot, never a problem that says why (D-047) |
| `src/realtime/scope.gateway.ts` | Socket.IO on `/socket.io`: authenticated connections (native: the bearer token in `auth.token`; web: the session cookie, only from `KS_PUBLIC_ORIGIN`); `subscribe_scope` joins first, then checks session validity and current access and leaves when refused (error ack on failure); every relayed hint re-authorised per socket (session and access, cache ≤ 30 s): `scope_revoked` for a dropped subscription, a disconnect for an invalid session; `revokeAccountSockets` notices disconnect an account's sockets; after a relay reconnect every socket is closed and must authenticate again; the things a client says over a socket are `presence_heartbeat`, answered `{ ok: true }` whether or not availability is shared, stored only for a person who chose to show it, and ignored when it follows the last by less than 10 s on one socket, and `room_typing` (a member of a room is typing in a discussion), answered `{ ok: true }` whatever happened, recorded only as a discussion and a ten-second hold that holds back an AI turn (D-165), never relayed or shown, and ignored when it follows the last by less than 3 s on one socket, and `conversation_typing` (a person is writing in a direct conversation, D-507), answered `{ ok: true }` at once whatever Social then decides, ignored when it follows the last by less than 2 s on one socket, and relayed to the other person's open apps as `friend_typing` with the conversation's id; no other socket commands |
| `src/http/supply.controller.ts` | Scoped create/read/list/cancel/retry adapters: immutable command receipts, current private request status and exhaustive sanitised refusal mapping |
| `src/http/geography.controller.ts` | Current own-world snapshot/catch-up, place-concept and place-group reads; admitted caller authority only, no Cartographer request or transition acknowledgement |
| `src/http/observations.controller.ts` | Legacy `POST /v1/observations/batch` and versioned `POST /v1/observations/recording-batch` (stored, not projected), plus the dev-only evidence diagnostics read (world allow-list; 404 elsewhere) |
| `src/modules/*.ts` | Feature wiring: identity (read ports, sign-in use cases and the mail sender chosen by configuration, the operator use case), content (read ports, the document renderer, the import use case), experience and evidence (intake) providers bound to this app's tokens |
| `src/queues.ts` | The backend's `releaseQueues` (applied by `migrate.js`) |
| `src/migrate.ts` | Migration command |
| `src/operator.ts` | Operator commands: `issue-sign-in` (refused in live and without `KS_ALLOW_OPERATOR_SIGN_IN=1`; link on stdout, diagnostics on stderr) and `content import-editorial --file <path>` (allow-listed worlds only; one JSON line on stdout, a `content.scroll_admitted` record and, for a refusal, its stage and issue codes and paths on stderr; exit 0 admitted or unchanged, 1 refused or failed, 2 usage) |

Routes: `GET /health` (release identity and relay state), `POST /auth/sign-in`, `POST /auth/redeem`,
`GET /auth/session`, `POST /auth/sign-out`, `POST /v1/actions`, `GET /v1/saved`, `POST /v1/experience/open`,
`POST /v1/experience/activate`, `POST /v1/experience/navigate`, `GET /v1/experience/exposures/{id}/document`, `POST /v1/observations/batch`
`POST /v1/content/requests`, `GET /v1/content/requests/{requestId}`, `POST /v1/content/requests/cancel`, `POST /v1/content/requests/retry`
and the dev-only `GET /v1/diagnostics/exposures/{id}/evidence` (404 outside `dev`, `stage`, `ci`, `local`). Request pipeline:
request context → `Cache-Control: no-store` under `/auth` → origin guard (403) → JSON-only bodies
(415 otherwise) → size-limited JSON parser (413) → body error handler → session/scope guard → feature gate → Nest routes → oRPC handler
→ problem encoder.
Request context also sets `Cache-Control: private, no-store` for every path under `/v1/` and `/s/`, known or not and whatever the
method, before the caller or the body is looked at, so a refusal or a 503 carries it too and a closed route looks like a missing one.

The strict `observation-batch.v2` intake mounts the shared recording contract at
`POST /v1/observations/recording-batch`. It passes the original generation and events to
Evidence under the guard-admitted authority and returns the initiating account/epoch,
submitted generation and independently current generation. A processed answer correlates
ordered event IDs and exact counts. A paused/stale answer is final `not_recorded`, with no
ingestion log or successful storage claim; an unknown response is retried with the same
body. The legacy route maps `recording_required` to the existing fixed 409 and never
converts a paused batch into a successful acknowledgement. Malformed or uncorrelated
backend output fails closed before success logging. These adapters and authored controller
fixtures establish source behavior only; complete production wiring, Actions and real
recording journeys remain separate gates.

## Recording control

Related: #381.

`POST /v1/privacy/recording/read` and `POST /v1/privacy/recording/set` mount the
Identity-owned current-policy and immutable-command ports. Both use the existing
Origin/session/current-scope guard. Read replies correlate the initiating read ID,
target and account/epoch. Set replies correlate the exact original command, requested
epoch, expected generation and requested boolean; an old replay acknowledgement is
historical and never replaces an independently current policy snapshot. No provider or
worker call occurs in either handler.

These two controls and `/v1/observations/recording-batch` select a closed recording
problem family and private/no-store caching before body parsing or authentication.
Validation replies retain only fixed protocol tokens; numeric event indices, unknown
keys, received values, arbitrary extensions and another family's privileged stale
metadata are discarded. This serializer selection grants no scope exemption.

The API selects the real required Experience recording effects for direct actions,
navigation, activation and exact Keep removal. Evidence uses the real PC-owned derived
effect and forwards the same original-generation capability to both Planner and
Geography material owners. The actual lifecycle reader and owning-account barrier
remain Identity-owned. Clear's existing factory binds the sealed current-registry
eraser, while HTTP still only accepts/reads the durable operation. Complete worker
wiring, hosted positive/negative composition, client controls and deployed journeys
remain separate acceptance requirements. No source change toggles owner recording or
authorizes a paid attempt.

## Media access

Related: S2.4.

Optional `KS_MEDIA_ROOT` enables local media delivery. The API never reads Cutroom settings/calls it.
`POST /v1/media/grants` is protected by the unchanged session + X-KS-Scope guard. For an existing Reel
exposure, it returns the consumer document and a 60s HMAC grant. `/media/:digest?grant=…` has a separate
reviewed session/grant boundary: every GET/HEAD re-resolves the live session, checks the exact grant
session/account/universe/epoch/audience/expiry/digest and the caller-owned admitted revision. Unknown,
foreign, withdrawn, stale or missing media all return 404. No broad `/v1` scope exemption was added.

Signing keys are random per API start; this design assumes one API instance/world. Restart invalidates
grants; the player's renewal/Retry recovers without creating an exposure. Grant URLs are credentials:
keep them in memory, never logs/evidence, never a public share. Responses use private/no-store caching,
no-referrer and SHA-256 ETags. Single ranges (including suffixes),206/416, If-None-Match/304, If-Range,
HEAD and Accept-Ranges are supported; multiple ranges are refused 416. Caddy must not compress media.
Logs use route templates and stable refusals only. Already-buffered client bytes cannot be recalled;
AccountScope synchronously pauses/clears playback on logout/account switch/privacy reset.

Explore discovery, exact return, navigation and offer activation dispatch to the Composer/Experience
consumers; current exposure context and Like/Unlike/Hide/Save/Unsave dispatch to their scoped
Experience consumers. Direct open/activate remains available. These are source capabilities;
fixture or release checks do not establish a live reading journey. Navigation ranks under the Composer policy the
world sets (`KS_COMPOSER_POLICY`, `v0` unless set; D-190, D-408).

Supply's `POST /v1/content/requests`, `GET /v1/content/requests/{requestId}` and
`POST /v1/content/requests/cancel` and `POST /v1/content/requests/retry` are thin adapters to Supply's create/read/cancel/retry ports. They use
the same origin, session, scope and JSON middleware as every account route. Create, cancel and retry
return their immutable command receipts; GET returns current status and schedules no work or
retry. A ready result identifies available content without activating it. Unknown and foreign
requests both answer `NOT_FOUND`; refusals disclose no private request body or backend detail.
These routes do not authorize production or wait for a provider.

`POST /v1/universe/places/groups/read` serves the person's own superclusters and clusters (`PlaceGroupsSchema`, #871) from the
admitted caller alone, as `places/concepts/read` serves planet topics: no account or scope in the input (only an optional `version: 'universe-place-groups.v2'`, which also lists the person's galaxies, #975; no version answers v1 as before), a refusal answers `UNIVERSE_UNAVAILABLE`, and
the read never forms, moves or names anything.

`POST /v1/universe/region/scrolls/read` serves the Scrolls the person read under one of their own regions' facet
(`FacetScrollsSchema`, #977, D-491) from the admitted caller and a region id alone: at most 24, in the order first read, each as the
address of the Scroll route and a title, with `more` (a yes or no) for released Scrolls of the facet they have not read. It names and
counts no unread Scroll. A refusal of scope answers `UNIVERSE_UNAVAILABLE`; another person's region, a place that is not a region and an
unknown id all answer `NOT_FOUND`. A gap in the reading proof answers 200 with `status: 'unavailable'`. A read only: no friend's visit
has it, and it records no exposure.

Geography's read-only `POST /v1/universe/geography/read` and
`POST /v1/universe/geography/deltas/read` use the existing strict bounded snapshot/cursor and
contiguous delta contracts. POST preserves their nested JSON bodies and retains the same origin,
session, scope and JSON guards. The backend derives the current own universe/epoch from the admitted
caller, validates selection/cursors and returns independent personal/geography/component revisions.
Foreign and unknown system selections both answer `NOT_FOUND`; mixed or expired cursors disclose
no foreign world. Empty/loading/lagging/unavailable and `snapshot_required` are explicit backend
states. Reads schedule no work, create no state row, acknowledge no presentation and grant no
formation, scene, provider or sharing authority. Scene projection and its consumer remain separate.
Installed-release HTTP fixtures exercise the real Nest/PG boundary without a worker or provider;
they are not deployed map or formation evidence.

Scene reads are `POST /v1/universe/scenes/sky/read` (every system of the map, a page at a time, for a client that
declared `scene-sky.v1`; D-417), `POST /v1/universe/scenes/manifest/read` and
`POST /v1/universe/scenes/chunks/read` (the latter two also by `selection: system`). Thin Nest adapters consume the canonical 307 contracts
and existing own-scope read ports, with the same Origin/session/X-KS-Scope/JSON/size guards.
Successful Scene bodies carry `Cache-Control: private, no-store`. Only admitted caller authority
is used; foreign/unknown selection or foreign-scope references disclose only NOT_FOUND.
Current own references retain the backend's explicit stale_manifest/unknown_chunk states.
Unsupported bounded capabilities return unsupported_version; detail/motion never change identity.
Manifest and chunk revisions remain distinct, including unchanged older immutable chunks in a
newer current manifest. Reads never enqueue, bootstrap, project, acknowledge presentation or
invoke providers. Scene provider construction includes an inert projector function binding,
with no API consumer or execution path. No private payload or reference is added to diagnostics.
Installed API/PG fixtures are authored transport evidence; actual dev endpoints, formation,
rendering, camera return and durable shown/skipped acknowledgement require separate acceptance.


## Keep places

Related: #246.

`POST /v1/experience/keep/read` and `POST /v1/experience/keep/place` mount the existing
Experience Keep ports. The admitted session/scope supplies authority; strict JSON bodies carry
only the declared target or membership/CAS command. The same Origin, session, scope and body
limits apply. The thin controller validates the strict output and its initiating scope/target
binding; malformed output answers coarse INTERNAL. Reads create no state or work. Sets retain
the existing atomic receipt/place/root/hint behavior and create no Evidence, exposure or job.

Both finite POST paths, including Express case/trailing-slash forms, set
`Cache-Control: private, no-store` before guards and body parsing. Their request-context family
selects only serialization: every error uses the closed Keep problem catalogue and schema-owned
issue tokens, with unknown/numeric path segments masked and arbitrary detail/value/instance
removed. Only a validated use-case stale refusal carries currentPlaceRevision. This tag grants
no authority; generic errors and legacy routes retain their existing behavior.

Actions fixtures use installed Nest plus disposable PostgreSQL, real session/Origin/scope gates,
CAS/replay/resave and actual lock barriers. Authored ordinary Scroll, maximal valid Scroll
(eight 100×100 simulation grids) and Reel metadata fixtures record cold samples plus 20 serial
warm reads/sets after three warmups. Separate module records include actual transaction/CPU,
query spans and callback-end-to-commit-return spans. Query spans include waits; commit-return
includes driver overhead. Raw samples and runner/Node/PG/document-size/hash metadata appear in
Actions logs. These are bounded probes, not production percentiles or a client latency budget;
full canonical admission and the existing 200ms CPU admission assertion remain unchanged.
A client mount requires separate inspection and approval of actual latency records. This source
mount does not establish a deployed endpoint, device journey or selective privacy clear.
Legacy asset-keyed Unsave still has its separate ABA limitation.

### Removing a Saved item

Related: #246.

`POST /v1/experience/keep/remove` now mounts the shared `keep-remove.v1`
declaration through a dedicated controller/use-case provider. JSON names an actual
Saved UUID plus immutable asset/ref and one command ID, never an asset-only Remove,
position/CAS/force/Undo override. Existing Origin/session/AccountScope guards and
root-held Identity own-account fence apply. Current authority precedes receipts;
identical valid historical replay precedes the membership that removal deleted.
A later resave is independent: replay of A acknowledges A without deleting B;
a fresh wrong/missing membership is fixed 404 without replacement metadata.
Corrected/withdrawn saved refs can be removed without Content admission/playback.

Every successful acknowledgement is historical and position-free. The existing
Unsave action/link/state/contribution/jobs, membership/place cascade, receipt and
root watermark commit together. New effects stop at the root counter limit.
Removal has a separate closed 14-code direct RFC 9457 family with seven fixed
schema-owned/masked issue tokens, including preparse/size/media-type/Origin/auth/
scope failures. Responses are `private, no-store`; no details, received values,
current position/CAS/replacement identity or arbitrary error data are emitted.
The old Keep Read/Set problem family and legacy action endpoints stay unchanged.

Actual installed Nest+disposable-PG CI fixtures exercise the mounted path and its
refusals/ABA/receipt/account/epoch/root races; these are source/fixture evidence,
not rollout, native/client or real two-device acceptance. The app's legacy
asset-keyed Unsave still requires its separate consumer migration. No Remove/Undo
UX, selective privacy completion or owner-history operation is claimed here.

## Saved paging

Related: #344.

GET `/v1/saved?pagination=saved-page.v1&filter=all&limit=20` reads a bounded live
keyset page, including exact Saved UUID/ref and actual kind for withdrawn rows.
Legacy empty/limit-only reads retain their original response. The paged branch
checks current root/account/epoch and the Clear barrier before decoding a cursor;
its response validates scope/filter/limit and the exact initiating cursor echo.
All Saved GET answers select private/no-store and a closed 14-code static-error
projection before authentication/query parsing. Logs carry the route template,
never the raw URL, cursor, decoder exception, private anchor or rejected key.

The API composes a separate random AES-256-GCM key per process, with purpose/world
AAD and account/universe/epoch/filter/limit/full-microsecond-key claims. The
versioned cursor lifetime is five minutes. Noncanonical encoding, tampering,
wrong binding, expiry, another instance or restart uniformly return fixed 409
SAVED_CURSOR_UNAVAILABLE. Refresh starts a new traversal; no new secret/env/table,
shared key, persistent cursor store or multi-instance portability is installed.
The framework-free use case sees an opaque codec port only. Ordinary personal
revision/content changes do not turn a live traversal into a frozen snapshot.

Actions-only tests exercise the installed release's native/web guards, 125-row
traversal, current correction/withdrawal, deleted anchors, private errors,
foreign/changed-filter tokens, real second-instance/restart rejection, and the
actual selective Clear barrier. Synthetic codec fixtures additionally prove
expiry boundaries and authenticated IV/ciphertext/tag binding. Source/CI tests
are distinct from deployed disposable-account and native/media acceptance.

### Private Region navigation (U04)

The central `apiControllers` registry mounts `RegionEncounterController` exactly once. Both POST `/v1/experience/region/preview` and `/v1/experience/region/open` use the normal session/native caller and current scope guard, and receive `private, no-store` before Origin/auth/body parsing. Closed problem projection masks rejected values and unrecognized paths. Preview is provider-free and read-only; Open composes the existing session/offer/activation engine with actual Geography and canonical Content ports. The response must echo the exact caller scope, request target, capabilities, displayed expectation and command/session identity. No client geometry, renderer position, operational approval or global fallback enters this API.

The galaxy moment (#982, D-493) mounts `/v1/universe/galaxy-moments/read`, `/claim` and `/finish` through `GalaxyMomentController`:
own scope only, `private, no-store`, the normal session and X-KS-Scope, and an answer that must name the caller's own universe and
epoch. Scenes owns the mark; no job, model or provider is called.

U05 (#363) mounts the three strict private POSTs `/v1/universe/formation/read`, `/claim` and
`/acknowledge` through the central controller index and existing Scenes wiring. Cache and closed
problem-family selection occur before Origin/auth/body parsing. All calls still require the
normal current session, X-KS-Scope, root/account/epoch/Clear checks; stored command receipts never
bypass current authority. Read is pure. Claim atomically writes the immutable receipt, once-only
claim and required expiry work, with disposable root hints that may arrive before the HTTP ACK.
The immutable receipt is not current animation permission; clients must use current status and
actual validated targets. ACK records the client's actual shown/skipped statement, not learning
or proof of rendering. No recovery, model or provider call is mounted on a read/status route.

### Friends operations

Related: #374.

The central controller index mounts exactly eleven existing profile/pair operations: own profile
GET/POST, exact handle lookup, pair read and request/accept/decline/cancel/remove/block/unblock.
They use actual session/native credentials, Origin/scope guards and root-held Identity own/pair
barriers. Social reuses the sole private pair aggregate and existing own-account provider; it
binds no invalidation/deletion capability. Current authority/epoch/lineage precedes historical
receipt replay. An old ACK is not current friendship, presence or media authority.

Only those exact mounted methods/paths select the closed Social problem family and private,
no-store before parsing/authentication. Received keys/values and private peer reasons are masked;
responses bind current caller scope, command/operation and selected public identity. Handle
lookup has no prefix search or account/email inference. Invite input remains explicitly unsupported;
visibility/presence and visitor publication remain unmounted declarations (rosters and invitations are
mounted below; conversations and share links in their own section). No contact action creates consumption evidence or model work.
The installed disposable-account CI journey is not populated two-account dev/client acceptance.


### Friends pages and invitation links

Related: #377.

The existing Social controller additionally mounts `friend-pages.v2` POSTs at
`/v1/social/friends/page` and `/v1/social/requests/page`, plus own `GET /v1/social/invites`
and POST `/v1/social/invites/create`, `/revoke`, `/resolve`. Exact finite paths select private/no-store
and closed Social errors before Origin/auth/body parsing. Legacy sharing.v1 list routes remain
unmounted. DTOs bind current caller, requestId/filter/public head, command/link/revision and requested
limits. Empty v2 items with next are scan progress; only next absence means captured scan exhausted.

Existing own/pair Identity gates and sole pair authority remain owning. Roster reads have bounded
current candidates and live eligibility/profile hydration; cursors are plain keyset records that
bind scope/filter/head/limit/anchor and the traversal time bounds. They survive a restart and work
on any instance (D-042).
Invites deliver a secret once separately from a hash-only store/immutable acceptance. Exact retry
never re-delivers it. Resolver and invite-target friend requests check current issuer/token/expiry
before effects/replay. No HTTP model/provider/job, presence, evidence or consumption path is added.
Schema 40 and hosted synthetic fixtures remain separate from real populated two-account/client use.

### Conversations, share links and the landing (D-042)

Related: #242.

`ConversationsController` mounts, all as private POSTs under `/v1/social/`:

- `conversations/start`, `inbox`, `read`, `history`, `changes`, `send`, `send/read`, `mark-read`, `mute`, `leave`;
- `content-shares/create`, `revoke`, `read` (one own link), `list` (own live links, newest first) and `resolve`.

They take the same session, `Origin` and `X-KS-Scope` pipeline as the other Social routes. Each is a thin
call of `CONVERSATION_USE_CASES` that maps a refusal to the closed Social problem family. Authority,
membership, friendship lineage and blocks are decided in the use cases, never here. No handler waits for a
model or a network call. Sending, receiving and opening a card create no consumption evidence.

`ShareLandingController` serves the two public routes (no session needed; D-008 already sends `/s/*` here):

- `POST /s/preview` returns the public metadata of a public link through the anonymous contract.
- `GET /s/:token` returns an HTML page (`share-landing-page.ts`). It has no script. Headers:
  `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex` and a strict
  `Content-Security-Policy`. Content text is escaped. A signed-in caller (cookie read, never required) of a
  conversation link sees "Shared in your conversation" and "Reply in Talk", which opens
  `/conversations/<id>?m=<membership>&r=<revision>`.

Unknown, malformed, revoked, expired, withdrawn and private links all render the same "This link is no longer
available" page with status 200, naming nobody. A read failure renders a "try again" page with 503 and
`Retry-After`, and logs `http.retryable_failure` (`landing_failed`). *Implemented. Not yet run on dev.*

`scope.gateway.ts` subscribes the new `inbox` scope (named by the caller's universe ID) and acks it with
the member's `inbox_heads` revision. A `room` scope (v3 R-1, named by a room's ID) is subscribed only by a current member of
that room (`READ_ROOM_MEMBERSHIP`). Every relayed room hint reads the sessions and the memberships of all its listeners again (`READ_LIVE_SESSIONS`, `READ_ROOM_MEMBERS_AMONG`): two reads however many listen, and no authorisation cache, so a removed member hears nothing more at once. A subscription is acked with revision 0; its
hints (a message sent, a presence lease starting or ending, someone leaving) carry the commit time in milliseconds.
`RoomsController` also serves `POST /v1/rooms/preferences` (a member's own AI level, keep-out choice, notification setting and notice mark; a
command) and `POST /v1/rooms/presence` (`here` or `away`; not a command). v3 R-3 (D-167 to D-169) adds `POST /v1/rooms/topics/list` (the
room's topics, sorted and tagged; a read), `POST /v1/rooms/discussions/useful` (mark a message Useful or take it back; a command),
`POST /v1/rooms/away/dismiss` (a command), and `POST /v1/rooms/inhabitants/ask` takes either a resident or an `about` message and a kind. Tests: `tests/integration/release/conversations-http.test.ts` runs the
installed API, a typed client, a Socket.IO hint, recovery after a missed hint and the landing states.

Private rooms (Rooms v6, #963) add five commands under `/v1/rooms/private/`: `create` (name, look, friends to invite), `rename`, `look`, `invites-open` and `members/remove`; the last four are the maker's alone. The
sixth room a person tries to make is `limit_reached` in the use case and answers as the closed problem `UNPROCESSABLE_REQUEST`; every other refusal is the usual one. The use case reads `KS_ROOMS_PRIVATE_MAX_MEMBERS`,
`KS_ROOMS_PRIVATE_PER_MAKER` and `KS_ROOMS_INVITE_LINK_DAYS` from `ApiConfig`.

Invite links and delete (5b) add `POST /v1/rooms/private/delete` (the maker's), `/v1/rooms/private/links/create` (any member while invites are on, one link for each member; the first answer carries the secret once, `delivery: available`, the same command again does not) and `/v1/rooms/private/links/revoke` (the maker takes back every link of the room, any other member their own), and `POST /v1/rooms/links/resolve` (the page of a link: a name, a look, who made it, up to three faces and a count, or one `unavailable` for every link that cannot be used) and `/v1/rooms/links/join`. The secret is a bearer token in a JSON body, never in a path or a header, and no answer but the first carries it. A join answers a real link that ran out, was taken back or points at a full room with `outcome: 'refused'` and a `reason` (`link_expired`, `link_revoked`, `room_full`) as a normal 200 answer, because Social's closed problem set has no word for them; a block, a removal, a room that is gone and a missing sharing profile are the closed problem `SHARING_UNAVAILABLE`. All five answer `Cache-Control: private, no-store`.

### Content threads (#243, D-046)

`ThreadsController` mounts private POSTs under `/v1/social/threads/`: `create`, `read`, `history`, `changes`, `send`,
`respond`, `mark-read`, `leave`, `inbox`, `snippets/open`, for party places (D-065) `places/read`, `places/set` and `places/hide`, and for Call it together (D-155) `calls/read` and `calls/lock`. The session, `Origin` and `X-KS-Scope` pipeline is the one
the other Social routes use (`request-context.ts` admits the `threads/...` paths). Each handler calls `THREAD_USE_CASES` and
maps a refusal to the closed Social problem family. Membership, friendship lineage, blocks, snippet validity and the
one-failing-friend rule are decided in the use cases. No handler waits for a model or a network call, and no answer
carries any member's position or seen marker; the one exception is `places/read`, which answers a thread's members with the
coarse places they chose to share (a part, `on` or `finished`, and a day), and `calls/read`, which shows a member a call's picks only once they locked their own and the party finished (a pick is a play result, kept by Social behind a wall: D-156). The scope gateway needs no change: a thread bumps the same `inbox_heads`
and hints the same `inbox` scope. Tests: `tests/integration/release/threads-http.test.ts` runs the installed API against
a real PostgreSQL. *Implemented. Not yet run on dev.*

### What if and Another perspective (#244, D-049)

`ScenariosController` (`src/http/scenarios.controller.ts`) mounts private POSTs under `/v1/social/scenarios/`: `draft`,
`draft/read`, `choose`, `list` and `remove`, through the same session, `Origin` and `X-KS-Scope` pipeline as the thread
routes. Each handler calls `SCENARIO_USE_CASES` and maps a refusal to the closed Social problem family
(`invalid_input` to `INVALID_REQUEST`, `stale_revision` to `SHARING_REVISION_STALE`, `command_key_reused` to
`COMMAND_KEY_REUSED`, `budget_unavailable` to `TOO_MANY_REQUESTS`, `unsupported` to `UNPROCESSABLE_REQUEST`,
`unavailable` and `made_to_order_off` to `SHARING_UNAVAILABLE`). Membership, the parent's revision, the caps and idempotence are decided in the use
cases; no handler waits for a model. While `KS_MADE_TO_ORDER_ENABLED` is off (the default in every world, D-436) `draft` and `choose` answer `made_to_order_off`; `draft/read`, `list` and `remove` still work. The API also reads `KS_SUPPLY_ASK_DAILY_CAP` and `KS_SUPPLY_ASK_PERSON_DAILY_CAP` (a question the Scroll itself suggests makes its ask order in the create transaction, D-218), serves `READ_ASK_ORDER_AUDIENCE` beside the branch audience (an ask order's Scroll opens for the person who asked), and maps `recording_paused` and `recording_stale` on a create to `RECORDING_PAUSED` and `RECORDING_POLICY_STALE` (409). It also reads `KS_SUPPLY_SCENARIO_DAILY_CAP` and `KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP` (five a day per thread, D-158).
Tests: `tests/integration/modules/scenarios.test.ts`. *Implemented. Not yet run on dev.*

### Quick answers (v3 S-9b, D-253 to D-255)

`QuickAnswersController` mounts `POST /v1/quick-answers` (ask: stores the words, one ledger row and one worker job in one transaction; answers a receipt or an honest `unavailable` outcome for a full day, a person's limit or a full queue, with no receipt), `GET /v1/quick-answers/{id}` (the person's own answer: waiting, answered with its label, or unavailable; a dismissed, expired or foreign one is `NOT_FOUND`) and `POST /v1/quick-answers/dismiss` (clears the words now; quiet about what exists). Refusals map `recording_paused` to `RECORDING_PAUSED` and `recording_stale` to `RECORDING_POLICY_STALE` (409), a Scroll, stop or words the person has not opened to `ASSET_NOT_FOUND`. No handler waits for a model: a worker writes the answer. The API reads `KS_SUPPLY_QUICK_ANSWER_DAILY_CAP` and `KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP`. Tests: `tests/integration/modules/quick-answers.test.ts`. *Implemented. Not yet run on dev.*

### Play (#473, D-180)

`PlayController` mounts two private POSTs under `/v1/play/`: `calls/lock` (`call.lock`: lock a pick on a Call it of an
exact Scroll revision; idempotent by `commandId`) and `results/read` (the caller's calls, sparks and combo for one revision).
Both answer `Cache-Control: private, no-store`. A lock answers `recorded: true` with the stored lock and results, or
`recorded: false` with a reason (`recording_paused`, `recording_generation_stale`) and nothing stored. Refusals are catalogue
problems: `NOT_FOUND` (a revision, call or exposure the caller does not have: one answer), `UNPROCESSABLE_REQUEST` (an option
the call does not have), `COMMAND_KEY_REUSED`, `PRIVACY_EPOCH_CHANGED`, `UNIVERSE_UNAVAILABLE`. Tests:
`tests/integration/modules/play.test.ts`. *Implemented. Not yet run on dev.*

### In-app notices (#962)

`NoticesController` mounts two private POSTs under `/v1/notices/`: `read` (the caller's own notices, newest first, a page at a time; a read) and
`mark-read` (the notices named, or every mention of one room; no receipt, and it hints the caller's own inbox so their other devices clear the badge).
Both answer `Cache-Control: private, no-store`, and a refusal is one of Social's closed problems (`INVALID_REQUEST`, or `SHARING_UNAVAILABLE`, which
says no more). The notices themselves are written by `RoomsController`'s `discussions/send`, in its own transaction. Tests: `src/http/notices.controller.test.ts`
and `tests/integration/modules/notices.test.ts`. *Implemented. Not yet run on dev.*

### Opt-in matching (#965)

`MatchmakerController` mounts two private POSTs under `/v1/matchmaker/`: `opt-in/read` (whether the caller wants to be matched into engine rooms, whether
they are told when they are, and whether they have a claimed profile, which turning matching on needs) and `opt-in` (turn either switch on or off: the state
wanted, so asking for the state a switch has changes nothing). Both answer `Cache-Control: private, no-store`. Two more POSTs carry the invitations a written room sends: `invites/read` (the caller's waiting invitations, each as its card shows it) and `invites/answer` (yes or no). A yes counts the room's live yeses in the same transaction and opens the room at `KS_MATCHMAKER_OPEN_AT`: the people who said yes and can sit together become members and the residents' welcome is looked at; a later yes joins an open room while the invitation lasts and it has a place. A yes that cannot join is kept, and the answer carries `notJoined` (`waiting`, `full` or `closed_to_you`, the last meaning someone in the room is in a block with the person, either way). A "Not now" keeps the room's topic from the person for `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`. The card's yes-sayers leave out anyone the caller blocked or who blocked the caller. A refusal is one of Social's closed problems
(`INVALID_REQUEST`, `SHARING_UNAVAILABLE`); two are told apart, as `UNPROCESSABLE_REQUEST`: a missing profile when matching is turned on, and `limit_reached` when a "not now" is changed to a yes with no place to take (the rooms the person is in and their other waiting invitations are at `KS_MATCHMAKER_MAX_ENGINE_ROOMS`). Each is possible only on its own route. No answer says how anyone is matched. The refresh
of a person's inputs and the nightly match run in the worker. Tests: `src/http/matchmaker.controller.test.ts` and `tests/integration/modules/matchmaker.test.ts`.
*Implemented. Not yet run on dev.*

### Feedback and reports (#250, D-055)

`FeedbackController` mounts private POSTs under `/v1/feedback/`: `not-interested`, `not-interested/undo`, `content-errors` and
`abuse-reports` (a report on a room's message is stored and reaches the operator; no route lists it, D-501). Each is a command with a
`commandId` (an identical retry answers the first outcome with `replayed: true`) and answers `Cache-Control: private, no-store`.
A refusal is a catalogue problem: `ASSET_NOT_FOUND` (Not interested on missing or withdrawn content), `NOT_FOUND` (a report target that is
missing, hidden or the caller's own: one answer), `TOO_MANY_REQUESTS` (25 reports in 24 hours), `COMMAND_KEY_REUSED`. No route returns a stored report to
a consumer.

