# modules/identity

Who a person is and how they sign in: accounts, their personal universe roots, email addresses,
single-use sign-in links and sessions (D-007, decided as the first-party implementation in D-022).

## Tables

| Table | Migration | Holds | Erasure |
|---|---|---|---|
| `identity.accounts` | `0001_identity`, `0086_universe_first_open` | One row per person: `status` (`active`/`suspended`) and `universe_first_opened_at`, set once by the first request that claims the Universe tab's first-open animation (D-114) | Account deletion (privacy work); Clear keeps it |
| `identity.universes` | `0001_identity` | The personal root: one per account (`universes_account_key`), `privacy_epoch`, `status`, `revision` | Account deletion |
| `identity.email_addresses` | `0007_identity_sign_in` | The account's normalised address (unique) and `disposable` (made by operator sign-in; cleared when the address proves itself by a mailed link) | Account table: account deletion |
| `identity.sign_in_links` | `0007_identity_sign_in` | SHA-256 of each link token, the address and its `domain`, `origin` (`email`/`operator`), the native `code_challenge` (or none), expiry ≤ 15 min (checked by the database), and who consumed it (`consumed_command_id`, `consumed_account_id`) | Account table: deleted a day after expiry by the scheduled sweep; account deletion removes the rest |
| `identity.sessions` | `0007_identity_sign_in`, `0055_account_privacy` | SHA-256 of each session token, `client` (`web` cookie / `native` bearer), the redemption command that issued it (`issued_by_command`), expiry ≤ 30 days (checked), `revoked_at`/`revoked_reason` (`signed_out`, `signed_out_everywhere`, `replaced`), and since 0055 the coarse `device_label` ("Chrome on macOS", from the `User-Agent` once, at redemption) and `last_used_at` (written at most every ten minutes) | Account table: an account's ended sessions are deleted at its next sign-in, and by the sweep 30 days after they ended; account deletion removes the rest |
| `identity.account_deletions` | `0055_account_privacy` | One operation per account deletion: the client-chosen `id` (also the receipt), `account_id`/`scope_id` while pending, `state` (`pending`/`completed`), `attempts`, `next_attempt_at`, `failure_code`. At completion it loses both links and stays as an audit row (id, two timestamps, state) | Account table: the audit row holds no personal data and is kept |
| `identity.data_exports` | `0055_account_privacy` | One personal data export: `state` (`preparing`, `ready`, `downloaded`, `expired`, `failed`), the file (`payload`, a bounded JSON, present only while `ready`), `expires_at`, and a one-time download link as its SHA-256 and expiry | Account table: the file goes at first download, at expiry (seven days) and with the account; Clear removes the person's exports; receipts go after 30 days |
| `ops.operator_sign_ins` | `0008_ops_operator_sign_ins` | The audit of every operator link: `world`, `issued_at`, `operator_source` (`cli:<user>`), `account_id`, `account_created` | Kept as an audit (not exploration history): clearing a universe leaves it; account deletion sets `account_id` to null (declared as an account-linked column) |

No token is ever stored: links and sessions are looked up by the hash of the presented token.
The erasure declaration (`adapters/erasure.ts`) lists the three account-keyed tables (the
inventory test fails for an undeclared identity table), the audit's account column, and
AgentMail's sent copies of sign-in mail, which no eraser of ours reaches. Clearing or resetting a
universe leaves identity alone.

## Public surface (`public.ts`, framework-free)

- Personal-scope types: `PersonalAuthority`, `PersonalScopeTx`, `SharedScopeTx`, `ScopeRefusal`,
  `WithPersonalScope`, `AuthorityHolds`, and for sign-in `WithResolvedPersonalScope` with
  `RootResolutionTx`/`RootResolution` (implemented by `infrastructure/postgres`).
- Read ports `ReadAccountUniverse`, `ReadUniverseAccess` (tokens `READ_ACCOUNT_UNIVERSE`,
  `READ_UNIVERSE_ACCESS`): claims that `withPersonalScope` rechecks under the lock. `ReadAccountAddress`
  (`READ_ACCOUNT_ADDRESS`): the address of an active account, used by the Operator module to decide who may
  look (#248); never for display, mail or logs.
- Sign-in use cases (tokens `REQUEST_SIGN_IN`, `PEEK_SIGN_IN_LINK`, `REDEEM_SIGN_IN`,
  `RESOLVE_SESSION`, `SESSION_VALID`, `READ_LIVE_SESSIONS`, `SIGN_OUT`, `SWEEP_SIGN_IN_RECORDS`) and
  `IssueOperatorSignIn`, with their typed results; `CheckPersonalAccountDisposable` (whether the account's address is disposable, read inside a locked
  personal root, for Supply's rule that a test account feeds no shared supply, D-413, D-414) and `ListDisposableAddresses` (disposable addresses by prefix and domain, for the
  canary's cleanup of its own accounts); `OPERATOR_WORLDS`, `operatorAddressMatcher`;
  the sweep's queue `sweepSignInRecordsQueue` (`events.ts`).
- Account privacy (#246): `ListSessions`, `EndSession`, `EndOtherSessions` (tokens `LIST_SESSIONS`, `END_SESSION`,
  `END_OTHER_SESSIONS`), `RequestAccountDeletion`, `ReadAccountDeletion`, `RetryAccountDeletion`,
  `RequestDataExport`, `ListDataExports`, `MintDataExportLink`, `ConsumeDataExportLink` (token
  `CONSUME_DATA_EXPORT_LINK`), the `AccountDeletionTx` capability, `deviceLabelOf`, and the queues
  `deleteAccountQueue`, `recoverAccountDeletionsQueue`, `buildDataExportQueue`.
- `withScopeAtCurrentEpoch(withScope, universeId, purpose, work)` (D-411): enters a universe named without its epoch, for shell
  operators (the dry runs). It claims epoch 1, then the epoch the scope's `epoch_changed` refusal names, as a system actor; `work`
  runs at most once and any other refusal passes through. No account is named or checked. It takes only a `WithDryRunPersonalScope`, the
  branded read-only scope `makeWithDryRunPersonalScope` returns, so a scope that can commit a write cannot be passed (a `@ts-expect-error` test
  proves it).
- Built by `adapters/nest-providers.ts`: `identityProviders` (read ports), `identityUseCases`
  (all sign-in use cases over one database; the mail sender from `IdentitySettings`),
  `signInProviders` (Nest wiring), `operatorSignInUseCase` (the operator command alone),
  `identitySweepUseCase`/`identitySweepProviders` (the worker's sweep), and `deleteAccountFor`/`dataExportFor`
  (deletion and export over one database, with the registry's functions injected by the composition root).

## Use cases

| Use case | Route | Authority, effects, failure |
|---|---|---|
| `requestSignIn({email, codeChallenge?})` | `POST /auth/sign-in` | None. A `codeChallenge` while native sign-in binding is off (`KS_NATIVE_SIGN_IN_BINDING`, the default on every world) → `refused: binding_not_enabled` (422, issue path `codeChallenge`; re-review N1). Accept the address only in a strict RFC 5321 subset (`domain/addresses.ts`: printable ASCII, one `@`, dot-atom local part ≤ 64, LDH domain with ≥ 2 labels and a non-numeric TLD, ≤ 254 in all; trimmed and lower-cased) or `refused` (422). One short transaction under the address lock: the address (3), and, each under its own advisory lock, recipient-domain (60) and world-wide (300) budgets per 15 minutes in that order, each counting only email links **already issued** (so malformed or refused requests spend none: review M2); the first full one → `rate_limited` (429 with `Retry-After`; a filled domain or world budget is logged once per window as `identity.sign_in_budget_full`), else insert the link hash (15 minutes, database clock) with the native app's challenge if any. After commit, one AgentMail send is started and **not awaited**: the answer is 202 for every acceptable address whether or not an account exists or the mail is delivered. No account is created. |
| `peekSignInLink({token, client, codeVerifier?})` | `POST /auth/peek` | Possession of the link. Read-only: for a web link the **full** address it opens (a mask such as `m•••@gmail.com` reads the same for a look-alike, and the holder could redeem the link and read the address anyway: re-review N6); for a native link the masked address, and only with its verifier; else `link_invalid`, exactly when redeeming it from this client would be. The redeem page shows "Continue as …" before it redeems (review m8). |
| `redeemSignIn({token, commandId, client, codeVerifier?})` | `POST /auth/redeem` | Possession of an unexpired, unconsumed link, and for a native link its verifier. One transaction (below). Unknown, expired, consumed-by-another-command, bound to another client (a native link needs its verifier; the web redeems only links without a challenge), operator links this world refuses (no operator sign-in, or an address outside its pattern), or a replay whose session has ended → `link_invalid` (400 `SIGN_IN_LINK_INVALID`, one answer for each). A suspended account → `account_unavailable`. Every refusal rolls everything back: a refused redemption consumes nothing (review m1). |
| `resolveSession(token)` | every authenticated request | Session unrevoked and unexpired, account and universe active; returns the account, its universe and the **current** privacy epoch (re-read every time, never remembered from sign-in). |
| `sessionValid({sessionId, accountId})` | sockets | The same session checks for a socket's session, on every subscribe and re-authorisation. |
| `readLiveSessions(sessionIds)` | sockets | The same checks for all the listeners of a room in one read: each session that still holds, with its account. Nothing is remembered between hints. |
| `signOut({sessionId, accountId, everywhere, reason?})` | `POST /auth/sign-out`; an account switch on a device (`replaced`) | One transaction: revoke the session (or all live sessions of the account) and `revokeAccountSockets` in the same transaction, so every API process drops the account's sockets on commit. |
| `issueOperatorSignIn({email})` | `dist/operator.js issue-sign-in` | Allow-listed worlds only (below). The address must match the world's pattern (`address_not_allowed`); finds or creates a **disposable** account, refuses an address that signed up by mail (`not_disposable`), writes a receipt, an operator link and the audit row, returns the link to print. |
| `sweepSignInRecords()` | pg-boss `identity.sweep-sign-in-records`, every 15 minutes (worker) | Deletes links a day past expiry and sessions 30 days after they ended, and retires exports (a ready file at its expiry, a build stuck for half an hour as failed, receipts after 30 days), in transactions of at most 500 rows chosen `FOR UPDATE SKIP LOCKED` (never waits on or deadlocks with a sign-in; review m12). |
| `claimFirstOpen({accountId})` | `POST /v1/account/universe/first-open` (D-114; *runtime-verified on the fixture stack, not yet on dev*) | One conditional update of `universe_first_opened_at` where it is null and the account is active, with no personal root and no other write. Answers `{claimed: true}` for exactly one request in the life of the account, from any device, and `false` after. The client claims as the animation starts, so a crash never plays it again. |
| `listSessions`, `endSession`, `endOtherSessions` | `GET /v1/account/sessions`, `POST /v1/account/sessions/end`, `.../end-others` | The caller's live sessions (coarse label, last use, "current"), or signing out one other or all other sessions with the same socket-revocation notice as sign-out. The presented session cannot be ended here (`current_session`, 409); another person's, an ended or an unknown id are all `not_found`. |
| `requestAccountDeletion`, `readAccountDeletion`, `retryAccountDeletion`, `process`, `recover` | `POST /v1/account/delete`; `GET /auth/deletion/{receiptId}`; `POST /auth/deletion/retry`; worker `identity.delete-account` and `identity.recover-account-deletions` | Account deletion, below. |
| `requestDataExport`, `listDataExports`, `mintDataExportLink`, `consumeDataExportLink`, `build` | `POST/GET /v1/account/exports`, `POST /v1/account/exports/link`, `GET /auth/exports/{token}`; worker `identity.build-export` | Personal data export, below. |

### Redemption, in one transaction

1. `lockLink`: read the link's address (no lock) → `pg_advisory_xact_lock` on the address →
   re-read the link `FOR UPDATE` (it now reflects any redemption that committed meanwhile).
2. Not bound to this client (PKCE-style S256: native needs the verifier of the link's challenge,
   the web a link without one), or an operator link this world refuses → stop. Consumed by this
   same command: the retry of a redemption whose answer was lost → enter that account's scope and
   replay. Consumed by another command, expired, unknown → stop.
3. Find the account by address, or insert the account, its address and its universe root
   (privacy epoch 1); a mailed link redeemed into a disposable account makes it a real one;
   consume the link for this command.
4. `WithResolvedPersonalScope` locks the universe root (`FOR NO KEY UPDATE`) and rechecks it exactly
   as `withPersonalScope` does; a refusal rolls back steps 1–3.
5. Receipt `(universe, commandId)`, operation `identity.redeem-sign-in`, request hash over the
   link's token hash and the client: identical replay → stored outcome, but only while a session
   this command issued is still live, which is revoked as `replaced` (a signed-out session is never
   revived: review m5); another request under the ID → `command_key_reused`; else insert it.
   Every refusal here throws, so steps 1–4 roll back too.
6. Issue a session (and delete the account's ended sessions), store the outcome
   `{accountId, universeId, accountCreated}` (version 1), commit. A replay issues a **fresh**
   session in place of the one whose token travelled only in the lost answer.

Concurrent retries of one redemption, two links for one new address, or several commands racing
for one link all serialise on the address lock: there is never a second account or universe for
an address (also enforced by `email_addresses_address_key` and `universes_account_key`).

## Lock order

**address (advisory) → (world sign-in budget, advisory) → sign-in link row → personal root → this
universe's rows**. Redemption and operator issue take them in this order; request-sign-in takes
the address lock and then the world budget's lock. Suspension
locks the universe row before changing the account status (so a command that passed its account
check cannot commit afterwards). Account deletion's worker transaction takes the address lock first, then the root, then the
account, then its operation row (`makeWithAccountDeletion`); its request transaction is an ordinary
personal scope plus the own-account gate and touches no sign-in link, so it cannot meet a sign-in
(address → link row → root) in a cycle. Every wait is bounded by the personal-scope lock timeout (a
timeout is a retryable
503)..

## How sign-in works end to end

1. **Request.** The person enters an address on `/signin`; the client POSTs `/auth/sign-in`; the
   API answers 202 and AgentMail sends `<KS_PUBLIC_ORIGIN>/redeem#token=ksl_…`. The token rides in
   the URL **fragment**: it never reaches a server, proxy log or `Referer`.
2. **Open.** The link opens the client's redeem page (`/redeem`, served as the static web export;
   `/auth/*` is the API's). The page reads the fragment, removes it from the address bar, asks
   `POST /auth/peek` whose account it opens, and asks the person to confirm with one tap:
   "Continue as mary@example.com" (a link someone sent to sign you into *their* account says so;
   native shows the masked address).
   Nothing is consumed by opening the link: a mail scanner or prefetcher that fetches or even
   renders the page signs nobody in. A native app asked for its link with the S256 challenge of a
   verifier in its secure store, and redeems with that verifier.
3. **Redeem.** The tap POSTs `/auth/redeem {token, commandId, client, codeVerifier?}`. Web: the response sets
   `__Host-ks_session` (HTTPS) or `ks_session` (plain-HTTP development) — HttpOnly, SameSite=Lax,
   Path=/, Secure on HTTPS, 30 days — and carries no token; the redemption must come from the
   world's own origin. Native: the response carries the bearer token once, for the platform's
   secure store. A device that still presents a session (an account switch) has that session
   revoked by the API, so no live session is left behind whose token the device discarded.
4. **Use.** Every request presents `Authorization: Bearer kss_…` (native) or the cookie (web);
   the API's session caller adapter resolves it with `resolveSession`. A web session's token is
   accepted only as the cookie and a native one only as a bearer token. Cookie-authenticated
   POST/PUT/PATCH/DELETE must carry `Origin` equal to `KS_PUBLIC_ORIGIN`, and a cookie socket
   handshake likewise (`ORIGIN_NOT_ALLOWED`, 403). Sockets: bearer in `auth.token`, or the cookie.
   Every account request also names its scope, `X-KS-Scope: <accountId>:<privacyEpoch>` (a
   socket: `auth.scope`); the API refuses any other claim than the presented session's account
   and current epoch with `409 SCOPE_MISMATCH`, so a tab whose cookie another tab replaced, or a
   scope from before a privacy reset, is never served (review M1, m11). One guard in front of
   every `/v1` route checks it (`apps/api/src/http/scope-guard.ts`; opt-outs only through the
   reviewed `UNSCOPED_V1_ROUTES` in the contracts; a release test walks `apiContract`: re-review
   N3), and handlers take the caller it admitted. The client's AccountScope owns its own
   credential, ends before a switching redemption is sent, rereads the session on
   `SCOPE_MISMATCH`, and ignores a reread that answers after the credential changed (re-review N5).
5. **Sign out.** `POST /auth/sign-out` revokes the session (or every session) and drops the
   account's sockets; the next request with that credential is 401.

## Operator sign-in (D-007)

`node dist/operator.js issue-sign-in --email <address>` in the API release tree, on the server
shell as the world's v2 user with the world's environment (`docs/v2/operations/environments.md`).
Refused before touching the database, and again right before issuing, outside the allow-listed
worlds `dev`, `stage`, `ci`, `local` (never live, whatever a production world is called), when
`KS_ALLOW_OPERATOR_SIGN_IN` is not exactly `1`, or without a valid `KS_OPERATOR_SIGN_IN_PATTERN`
(one address, at most one `*` in the local part, a literal domain: dev and stage use
`*@test.knowscroll.space`, a domain that receives no mail). Only addresses matching the pattern
get a link, and the API checks the pattern again when the link is redeemed (an API without
operator sign-in refuses every operator link). It only ever opens disposable accounts (made by
itself; an address that proved itself by mail is `not_disposable`). Every use writes the audit
row in `ops.operator_sign_ins` (world, time, `cli:<SUDO_USER or USER>`, account), one
`identity.operator_sign_in` record (stderr; never the address, token or link) and a receipt in the
account's universe; the link is printed on stdout only. Operator links carry no native binding:
they are redeemed on the web.

## Mail

`adapters/agentmail-sender.ts` follows `docs/v2/operations/providers-and-secrets.md`: one
`POST /v0/inboxes/{inbox}/messages/send` with `Authorization: Bearer`, no retry, no redirect
following, the timeout (default 10 s) covering the body, at most 64 KiB read, success only for a
2xx whose body has a `message_id`; never throws; refuses to run inside a transaction. The use case
logs one `identity.sign_in_mail` record per send (`sent`, or `failed` with a fixed reason and the
HTTP status) without address, token, link or key. Production refuses to start unless the sender is
AgentMail and `AGENTMAIL_API_KEY`/`AGENTMAIL_INBOX_ID` are set (no other base URL). The CI fixture
sender (`adapters/fixture-mail-sender.ts`) records mail in memory or a JSON-lines file and is
refused outside `NODE_ENV=test` in a `ci`/`local` world.

## Failure behaviour

- A delivery failure is logged once and is otherwise invisible: the answer stays 202. The person
  asks again (a new link; there is no silent resend).
- A lost redemption answer: the client retries with the same `commandId` before the link expires
  and gets the same account with a fresh session.
- A lock wait beyond the timeout, a deadlock or a statement timeout: retryable 503, nothing written.
- A refused redemption (suspended account, stale receipt) writes nothing: the link stays usable.
- A lost access-revocation notice: the gateway rechecks the session on every subscribe and
  relayed hint and makes every socket authenticate again after a relay reconnect.
- Rate limits: per API process 10 sign-in requests and 30 peeks or redemptions per client per 15
  minutes (an IPv6 client is its /64, an IPv4-mapped address its IPv4); taken first, so a
  client's junk spends only its own budget. That limiter is a flood brake, not a source of truth:
  it lives in memory, starts empty after a restart, and forgets the client counted longest ago
  once it counts 10,000, so a client spread over more addresses than that recycles its budget.
  What caps mail are the durable budgets, counting only links issued: 3 per address, 60 per
  recipient domain and 300 per world per 15 minutes (the domain and world ones each serialised
  by an advisory lock, so they hold exactly under concurrency: re-review N4).

## Before native sign-in binding is enabled (`KS_NATIVE_SIGN_IN_BINDING=1`; re-review N1)

It stays off on every world until the native app ships. With it on as built, anyone can ask three
links for a known address bound to a challenge only they hold: the person's mailbox fills with
links neither the web nor their app can redeem, and the per-address budget then refuses the
person's own requests for 15 minutes, repeatably. Before turning it on, one of:

- count the address budget per binding (`address, code_challenge`), so bound links never spend
  the budget the mailbox owner's own requests need; or
- let the web redeem a bound link with a short out-of-band code printed in the mail body (never in
  the URL), so whoever reads the mail can always sign in, while an interceptor of the URL alone
  still gets nothing.

Either needs its own tests (the review's probe p15 must stay a refusal for the attacker and a
working link for the owner).

## Before live (re-review N2, owner decision)

Fine for dev and stage (a handful of people). Junk no longer spends the budgets, but valid
addresses do and their mail goes out: about 30 IPv4 addresses per 15 minutes can fill the world
budget (300) and switch sign-in off for everyone, mailing strangers from the shared inbox; 6
addresses and 20 `@gmail.com` recipients fill one domain's budget (60). Options to decide before
live:

- at saturation keep answering 202 but send only to addresses that have an account, from a
  reserved budget (the answer stays identical, so no oracle);
- at saturation put a challenge or proof of work in front of `/auth/sign-in`;
- aggregate the per-client limit by IPv4 /24 and IPv6 /48 and count only links issued per client
  (durably, not in this process's memory).

## Not here yet

Privacy-epoch changes (privacy work) must call `revokeAccountSockets` in their transaction (the
scope claim already refuses an old epoch's requests if the notice is lost). Native magic-link
opening (universal/app links) needs mobile builds (owner decision 2); the device binding is built
and tested only against fixtures until then.

`CHECK_PERSONAL_OWNER_ACTIVE` (#239) reads the owning account's current `status` inside an already
locked personal scope, including for a system worker. Suspension operations follow the existing
root-before-account mutation protocol; this port adds no account row lock or reverse lock order.
Supply checks it before and after Content authority waits, before resolver effects. It observes
account suspension only. `withPersonalScope` still handles universe status/epoch; session/device
sign-out does not revoke an already accepted private demand or impersonate the original actor.

## Account authority fences

Status: implemented, CI-tested against real PostgreSQL. Related: #246.

`accountAccessUseCases({ db, lockTimeoutMs })` in `adapters/nest-providers.ts` builds the
framework-free `FenceAccountPair`, `FenceOwnAccount` and internal `InvalidateOwnAccountAccess`
ports; `accountAccessProviders` binds their explicit public tokens. No HTTP route is installed.

For a peer operation: enter the actor's personal scope, take exactly two `identity.accounts`
`FOR SHARE` locks in sorted UUID order, then **separately** read both account/universe states
and epochs, then lock at most one shared root. Never lock a peer personal root. This uses the
existing one-universe-per-account constraint; account UUIDs and root ownership must never be
reused/reparented. The returned snapshots are valid only inside that transaction. Before private
context, receipt replay and final application, callers check the prepared participant epochs and
current pair/membership/visibility/source revisions; shared receipt hashes must include these
explicit authority inputs because shared receipts have no automatic actor epoch column.

Own profile/visibility/publication mutations take `FenceOwnAccount` (`FOR UPDATE`) before domain
rows. All epoch/status/root removal and access-revoking writers must take that own exclusive
fence under the personal root. Account deletion additionally takes Identity's address locks before
the root. Never take an account gate after a shared root or upgrade a pair SHARE gate. The runtime
scope guard refuses second gates, late acquisition and closed capabilities before SQL.

`invalidateOwnAccountAccess(authority, 'advance_epoch' | 'suspend')` is an internal authority
barrier: own root → own account UPDATE → increment epoch/revision → optional account suspension
→ commit-bound `revokeAccountSockets`. Both modes advance epoch; reactivation must retain the
new epoch. Counter exhaustion refuses without effects. The scope retains its frozen old epoch;
follow-on work needs a fresh scope. This operation does not erase data, complete a reset/delete,
create a privacy completion receipt or expose a public endpoint. Session logout keeps its existing
meaning. Global socket disconnect remains a disposable notice with the existing relay/cache
limits, not guaranteed instantaneous removal during relay outage.

## Selective Clear: the durable core

Status: implemented, CI-tested against real PostgreSQL. Related: #345.

`clearExplorationFor` is an opt-in outer factory. It does not register a normal queue, HTTP route,
worker or client. Composition must provide the closed Reasoning accounting port and the complete
`explorationStores` runner, install `clearExplorationQueue`, and implement current-session privacy
error handling and client purge/refresh before exposing it. No owner clear, provider call or host
rollout follows from this source prerequisite.

Start/status enter a live `PrivacyScopeTx`: root lock → own-account UPDATE fence → fresh active
account/current-epoch checks → account-lifetime command lookup. Exact replay returns the immutable
original acceptance without advancing the epoch or enqueueing; its historical `toEpoch` never
supplies current authorization. Fresh acceptance records operation, bounded exact financial identities,
one epoch/revision advance, exact root barrier, socket revocation and required pg-boss work in one
marked transaction. A lost acknowledgment is recovered by exact retry under a fresh current session.

Ordinary personal scope, lock-free authority and socket access refuse an active barrier. Only the
existing Identity sign-in resolved-scope entry can issue/refresh sessions during the barrier. It is
not an exploration bypass; only Identity composition calls this entry, frozen by an Actions fixture.
Old personal receipts are removed through the accepted `fromEpoch`, preserving new auth receipts.

Worker delivery uses stored operation identity, never payload epochs or a selected cleanup phase.
Before `core_done_at`, a separate live `ClearCoreTx` runs owner callbacks in FK order. Every store
needs an explicit disposition. All Saved UUID/ref/revision/time/place/CAS tuples and all Social rows
are preserved. Owner callbacks delete history of every epoch/version and retained/dead queue data;
shared Content/Supply/Cutroom/pool are untouched. Completion and clearing only this barrier commit
together. The core capability is revoked immediately at completion. Later delivery obtains only
`ClearAccountingTx` bound to the captured set; it cannot erase fresh exploration or open a newer
operation's barrier. Core/completion timestamps, receipt fields and captured identities are guarded
against reversal or rewriting by migration 0034.

The financial exception retains marked/redacted current UTC budget-window links so Clear cannot
reset per-scope allowance. Unproved/dispatched/unknown liabilities remain pending; no privacy flag,
timeout or retry refunds or resends them. Exact terminal identities can be pruned after the window
closes without changing global/role receipts, late usage or brakes. The capture cap is 1000 tuples,
with SQL byte/identity guards before materialization (under 1 MiB); overflow/missing proof refuses
acceptance. `completed_live` permits this declared minimal resolved retention, and excludes backups,
provider copies and offline devices. Read-only status/replay never create reconciliation work.

All database/queue/race tests run in Actions only. Source opt-in composition is distinct from API,
client, worker drain, disposable runtime journey and dev/stage privacy acceptance.

Clear operations and their liability children are account-lifetime stores, not exploration rows.
They therefore use `account_id` plus a restricted `scope_id` universe FK and are both registered in
Identity's `accountTables` inventory. Insert guards require the account to own that scope and each
child to match its operation. Account/root deletion remains restricted until a future account
lifecycle handles these receipts explicitly. Omitting either declaration fails the existing schema
inventory. Keeping them out of the ordinary universe eraser preserves that eraser's established
semantics and assertions; tests separately prove lifetime receipts survive repeated selective Clear.

### Bounded durable recovery

Related: migration 0035.

The opt-in `recoverClearOperationsQueue` is a strict version-only cron every five minutes.
`clearExplorationFor(...).recover()` discovers at most 25 existing operation IDs, then re-enters
root → account → exact operation maintenance with 250 ms lock and 2 s statement bounds. It rechecks
current pg-boss delivery state under that lock. An expired claim, exhausted/dead-lettered delivery
or lost worker does not become a second outbox or grant new user authority: the same transaction
records a coarse failure/cooldown and enqueues only that operation's fixed Clear job. Three recovery
waves with at least 15 minutes between waves bound automatic retries; exhaustion stays honestly
failed and requires separately authorized internal maintenance. A database outage cannot persist
an error while the database is unavailable; the normal durable schedule recovers once access returns.

Completion with current-UTC retained accounting links also stores `cleanup_due_at` at next UTC
midnight atomically with its required exact-set cleanup job. A separate cleanup recovery counter
and cooldown cover loss/exhaustion of that post-completion delivery. This completed-operation path
can verify/prune only captured identities and clear its due marker. It never rewrites completion,
sets a failure on a completed receipt, reopens core removal, clears a later barrier, or creates
endless completed wakeups. The marker cannot be retimed or reintroduced after it is cleared.
Migration 0035 derives a due marker for preexisting completed receipts from Identity's own captured
budget-window identities; it never reads or changes request/output bytes or financial states.

Source remains opt-in. Normal queue/scheduled consumer registration and installed-release recovery
are separately composed; neither status reads nor command replay perform recovery.

Discovery uses immutable operation-ID keyset pages: read 26, process at most 25. A version-only
scheduled job captures the current maximum operation ID. Before exact operation work, the same
bounded discovery transaction persists at most one fixed-queue continuation carrying strictly
advancing `afterOperationId` and that unchanged `throughOperationId`. Live or root-busy heads
therefore cannot hide a later orphan. The final page never creates a child; accepted operations
above the captured ceiling wait for a later cron pass. Identical live cursor/ceiling children
are deduplicated under a bounded transaction advisory lock using pg-boss retention/lease/heartbeat
semantics. This lock grants no personal authority. Each delivery is bounded; a whole finite pass
may span many deliveries. Overlapping cron passes can inspect the same operations and can have
different ceilings; exact operation locks, live-delivery rechecks and capped counters still govern
effects. This does not promise a global once-only scan or recovery while the queue/database stays
unavailable. Missing/exhausted continuation deliveries are revisited by later scheduled passes.

## Recording policy (Pause and Resume)

Status: implemented in source and CI; not exercised on a running system. Related: #381.

`recordingPolicyFor(db,{lockTimeoutMs})` exposes opt-in `set` and `read` use cases over the strict
recording-policy.v1 contracts. No controller, control, collection path or worker is installed.
This prerequisite alone does not implement Pause: every evidence/growth owner must carry and
fence original generations before the API and P02 can be exposed.

0041 adds on/generation to the existing personal root, initial 1/on, odd/on and even/off. A SQL
trigger allows only identical fields or exactly one generation increment with a boolean flip;
Clear/epoch changes leave both fields untouched. No reset/wrap is possible. New accepted commands,
including no-ops, advance the existing root revision once. Reads and replay never advance it.

Set enters the existing genuine personal root, then own-account UPDATE gate, then a fresh current
root/account/epoch/barrier read BEFORE account-lifetime command lookup. The command key is
(account,command UUID); it stores the exact original validated body (canonical hash, preserving
UUID spelling), actual owner/root, requested epoch, from/to/on/changed/time and outcome version 1.
Changed bodies conflict. Fresh stale expectations refuse; an exact old authorized retry can
recover its immutable ACK after later toggles or completed Clear without retoggling. An old ACK
is not the current policy. Pure reads echo readId/target/current scope/root revision/policy and
separate historical command receipt. Neither read nor replay repairs or enqueues anything.

Identity's public `FencePersonalRecording(personal,originalGeneration)` is an additive capability
for new durable personal contributions. Its Postgres implementation rechecks current root/owner,
active account, epoch/barrier and original-current on generation under the already-held root.
Undefined legacy generation is accepted ONLY initial 1/on, and is permanently refused after any
actual toggle. It takes no second root, account-gate upgrade or lease. `RecordingScopeTx` and
`recordingTransactionOf` preserve genuine personal capability lifetime and reject copied/fabricated
or closed objects. This capability must be freshly checked at each later personal application;
never relabel delayed work with the latest generation. Necessary explicit commands retain their
existing PersonalScopeTx authority while recording is off.

`readPersonalRecordingNow(scope)` (D-270, `infrastructure/postgres/recording-scope.ts`) reads where the person's recording is under
the root the caller already holds: on at a generation, paused, or not usable. It authorises nothing. A personal model step that
carries no generation of its own (a free-text ask, Jev, What-if, a room's answer) reads it in its first transaction and stamps its
run with that generation; the run's fence then checks the generation again at every private read and write. The reasoning
facade exposes it as `currentOwner` and `currentGeneration`.

recording_commands is an immutable account-lifetime receipt store in Identity's account-deletion
inventory. Selective Clear preserves it and root policy. No account deletion/export executor,
authentication bypass, shared-production suspension or provider/accounting permission follows.
Authored synthetic lock/SQL/Clear fixtures run in Actions only; source/static/schema evidence is
not deployed end-to-end Pause or disposable-account dev acceptance.

## Recording lifecycle witness

Status: implemented in source and CI; not exercised on a running system. Related: migration 0044.

Actual createAccount explicitly inserts mode 1, whose root INSERT trigger atomically records the
account/epoch 1 birth witness. Disposable operator accounts use that same creation path. Existing
NULL roots, timestamps, missing state and old Clear receipts cannot claim birth. The backend's
`eraseCurrentExploration` runner runs the real registry's Clear erasers after the schema inventory
passes, and issues a live ClearCoreTx proof. A test registry cannot issue it.
coreDone writes its timestamp, creates the current witness and releases the barrier atomically.
A witness holds the epoch, account and origin (birth or Clear) and no registry digest (0051).
It does not wait for old unknown financial liabilities; recording generation/on and account
recording receipts retain their account-lifetime values.

READ_RECORDING_LIFECYCLE takes a genuine RecordingScopeTx after the caller's sole owning-account
UPDATE gate. It reads current owner/epoch/status/barrier/g plus the exact witness; it neither
acquires another root/account lock nor repairs anything. Fresh, legacy_unknown, not_ready and unavailable are distinct. not_ready means a valid mode 1
root/current original generation and actual own fence, with its current owner/epoch witness
absent. Necessary commands remain available with no eligible origin/session/credit; this never
grants legacy fallback. Genuine authority/protocol/dependency failure remains a hard refusal. A private live scope brand is issued only by the actual successful own UPDATE/fresh read; root-only, pair-only and failed-own scopes are unavailable. Copied/closed scopes fail. Full erasure removes this exploration witness; account
deletion also owns its account FK. No automatic recertification follows erasure or sign-in replay.
No API/control, provider permission or complete Pause/runtime acceptance is introduced.

The Planner and Geography `runs.recording_account_id` links are declared account columns, erased with
their owning run rows. Runtime audit identity checks keep the exact scope, epoch, exposure, generation
and audit predicates with positional SQL arguments. No full Pause/runtime or deployment acceptance
follows from static checks.

## Account deletion (D-043)

Starting deletion signs the person out on every device. This device keeps a receipt so it can
check progress or ask for a retry after sign-out. Those two requests use the receipt and have
an in-memory limit of 120 requests per client address per 15 minutes, shared with export downloads.
The receipt exposes only progress; it cannot sign in, read personal data or cancel deletion.

```mermaid
sequenceDiagram
    participant Device
    participant API
    participant Database
    participant Worker
    Device->>Device: Keep a new receipt ID before sending
    Device->>API: POST /v1/account/delete (session, scope, epoch, confirmation)
    API->>Database: Lock own root and account; mark deleting; end sessions; record and enqueue
    Database-->>API: Commit all effects together
    API-->>Device: 202 accepted; clear web cookie
    Worker->>Database: Lock address, root, account, operation; run registered erasers
    Device->>API: GET /auth/deletion/{receiptId} (no session)
    API-->>Device: in_progress, needs_retry or completed
```

The worker may start as soon as the transaction commits, before the HTTP response reaches the
device. Keeping the receipt before sending covers a lost acceptance response.

### Where the authority comes from

Follow these files in order:

1. The app's [delete panel](../../../../../apps/client/features/privacy/delete-panel.tsx) shows
   the consequences and confirmation. [requestAccountDeletion](../../../../client-core/src/account-deletion.ts)
   saves the receipt before sending. Acceptance ends the local account scope; a lost response
   keeps the receipt so the device can check progress.
2. The [wire contract](../../../../contracts/src/account.ts) requires the receipt, expected
   privacy epoch and exact confirmation token. The API's
   [AccountController](../../../../../apps/api/src/http/account.controller.ts) requires the
   authenticated caller for the start request and rejects a mismatched epoch.
3. [makeDeleteAccount](application/delete-account.ts) enters `withPersonalScope` and takes the
   own-account gate. [deletionStore](adapters/deletion-store.ts) inserts the operation, marks
   account and universe `deleting`, advances the epoch, deletes sessions, revokes sockets and
   enqueues `identity.delete-account` in that transaction. A used receipt writes nothing.
   An unfinished Clear or an unavailable account refuses the request. A 202 means durable,
   not erased. Status checks requiring `active` now refuse requests, sign-in and personal work.
4. The [worker consumers](../../../../../apps/worker/src/privacy.ts) run the registered
   erasers under a separate deletion transaction. Its system authority comes from a pending
   operation bound to a deleting account and root, rechecked under address → root → account →
   operation locks; an ordinary personal scope cannot act on that deleting root.
5. The two `/auth/deletion` handlers deliberately need no session. They look up the receipt,
   apply `receiptPerClient`, and return no account details. The device's
   [receipt session](../../../../client-core/src/deletion-receipt.ts) lives outside the account
   scope so sign-out does not purge it. Web uses local storage; native uses encrypted platform
   storage with asynchronous writes, so an abrupt exit before the write can lose the latest change.

### Completion, failure and recovery

The worker first calls every module's `erase`, then `eraseAccount`. Identity removes address-linked
sign-in links, sessions, Clear and recording receipts, exports and their jobs, the address, and
its link in the operator audit. Social removes the profile and relationships and updates surviving
roster heads; shared command receipts go through their owning eraser. Shared history follows each
module's erasure declaration rather than deleting another person's records.

When every report is `completed`, the operation loses its account and root links, becomes a
completed audit row, and the root and account are removed. If reasoning reports an unknown paid
outcome, the worker commits the erasure it can finish and postpones completion: it never refunds
or resends that paid attempt. An eraser reporting `failed`, an exception or an undeclared foreign
key rolls back the transaction. A repeated delivery after completion has nothing to do.

`identity.recover-account-deletions` runs every five minutes. It queues at most 25 due pending
operations and moves their next recovery time fifteen minutes out. The final failed delivery
marks `needs_retry`; `POST /auth/deletion/retry` queues the same operation again. For example,
`{"state":"in_progress"}` means the account remains fenced while work or accounting is pending;
it does not promise that all data is gone. An unknown receipt returns 404.

Backups, provider-held copies and offline devices are outside live erasure. There is no cancel
operation. Do not infer a retention date for those copies from a completed receipt.

### Focused checks and evidence

From the repository root, run client recovery fixtures with
`pnpm --filter @knowscroll/client-core test -- src/account-privacy.test.ts src/deletion-receipt.test.ts`.
The [account integration test](../../../../../tests/integration/modules/account-deletion.test.ts)
checks real registered stores and retries. The installed HTTP journey is
[account-http.test.ts](../../../../../tests/integration/release/account-http.test.ts); run it through
hosted release CI against a disposable database. These are test entry points, not a claim that
this cleanup exercised account deletion on dev or a physical device. Historical behavior choices
are in [D-043](../../../../../docs/v2/decisions/D-043.md); current storage is described above.

## Personal data export (D-043)

Status: implemented, runtime-verified. Related: #246.

`POST /v1/account/exports` records an export under the client's id and enqueues `identity.build-export` in one
transaction (asking again while one prepares returns that one; the newest five are kept). The worker builds the
file inside the person's locked scope: every module's `export.read` returns bounded sections of that
person's own records in readable fields (titles and times, never IDs, hashes, tokens, scores, prompts or
another person's data: Social reports counts, not friends). A Keep place is words ("at 0:31", "part 2 of 5"), never the stored position. A module with nothing to say (all its stores are internal) has no section, so the file never names `composer`, `planner` or the like. The file is JSON, at most 8 MiB, stored on the
export row. `POST /v1/account/exports/link` mints a link (`/auth/exports/kse_…`, 60 seconds, one use, stored
only as a hash); `GET /auth/exports/{token}` needs no session, hands the file over as an attachment and
removes it from the row in the same transaction, and only for an account that is still active. Every other
method, HEAD included, answers 405 and spends nothing, so a link prefetcher cannot use up the one download. Clear removes
the person's exports (an export is a copy of the history Clear removes). Readable HTML is not built: one JSON
file is the portable format.

## Whether an account is a disposable test account (#674, D-414)

`CHECK_PERSONAL_ACCOUNT_DISPOSABLE` (`CheckPersonalAccountDisposable`, `adapters/scope-owner.ts`, bound by `identityScopeOwnerProviders`) answers, inside an
already locked personal root, whether the account behind it signs in with an address that matches the world's operator pattern and was never proved by a
mailed link (`identity.email_addresses.disposable`, see "Operator sign-in" above). It is a plain read: no lock, and an account with no address is not
disposable. Supply uses it so that a test account never feeds shared supply: no gap signal is recorded for what such an account reads or asks. Nothing in
Identity changes; the owner rule from the canary review is enforced by the module that would otherwise count the reader.
