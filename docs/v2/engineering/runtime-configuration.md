# Runtime configuration

Every process validates its environment once at startup (`packages/backend/src/infrastructure/config`).
An invalid environment logs `config.invalid` (variable names and problem kinds, never values)
and exits with status 1. Secrets reach the process only through its environment file; never
print them.

## Release identity (API and worker)

| Variable | Production | Development/test default | Meaning |
|---|---|---|---|
| `NODE_ENV` | `production` | `development` | `test` is required (with `KS_WORLD` `ci` or `local`) by any test-only adapter; production refuses them all |
| `KS_WORLD` | required, `^[a-z][a-z0-9-]{0,31}$` | **required** (no default) | world name reported by `/health` and in every diagnostic record; a missing world never becomes `local`, so it cannot enable test-only adapters. Local runs set `KS_WORLD=local`, CI sets `ci` |
| `KS_COMMIT` | required, 40 lowercase hex | `unknown` | commit the release was built from |
| `KS_ARTIFACT_SHA256` | required, 64 lowercase hex | `unknown` | SHA-256 of the release artifact, reported by `/health` |

## API (`node dist/main.js` in the `api/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | required | `postgres://` URL of the world's database (credential) |
| `PORT` | required | listen port |
| `KS_LISTEN_HOST` | `127.0.0.1` | listen address (Caddy proxies to loopback) |
| `KS_DB_POOL_MAX` | 10 | pool size |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 15000 | per-statement timeout; idle-in-transaction timeout is twice this (≥ 60 s) |
| `KS_BODY_LIMIT_BYTES` | 65536 | JSON body limit; larger bodies get a 413 problem |
| `KS_SHUTDOWN_GRACE_SECONDS` | 20 | longest graceful stop before exit 1 |
| `KS_SCOPE_LOCK_TIMEOUT_MS` | 5000 | longest wait for a personal-scope lock before a retryable 503; must be below `KS_DB_STATEMENT_TIMEOUT_MS` |
| `KS_AUTH_ADAPTER` | `session` | how callers are authenticated. `session`: identity's sessions (S1.3, D-022) — the web session cookie or `Authorization: Bearer kss_…` (and the Socket.IO `auth.token`). `test-bearer`: CI fixture that trusts `Authorization: Bearer test.<accountId>` (and the Socket.IO `auth.token` `test.<accountId>`); refused at startup unless `NODE_ENV=test` **and** `KS_WORLD` is `ci` or `local` |
| `KS_SOCKET_AUTH_CACHE_MS` | 30000 (max 30000) | how long a socket's authorisation (session validity and scope access) may be reused before a relayed hint rechecks it; cleared whenever the relay reconnects |
| `KS_SUPPLY_CREATE_DAILY_CAP` | 20 in `local`, otherwise 0 | how many shared Scroll productions people's requests may start per UTC day (D-037); 0 turns Create off, so a request for missing supply closes as `budget_unavailable`. Set it to the same value as on the worker (max 500) |
| `KS_SUPPLY_PLANNER_CREATE_DAILY_CAP` | 5 | how many productions the Planner's demand may start per UTC day, counted apart from people's asks so it cannot starve them; never above `KS_SUPPLY_CREATE_DAILY_CAP` (0 there turns Create off for both). Set the same value on the API and the worker (max 500) |
| `KS_SUPPLY_GROWTH_DAILY_CAP` | 10 | how many new Scrolls Create may start per UTC day from recipes stored in the database (D-412), for people's asks and the Planner's demand alike; every one is held for an operator's read. Counted apart from the two caps above, so it never uses or reduces what either needs. 0 turns growth off; `KS_SUPPLY_CREATE_DAILY_CAP=0` still stops everything. Set the same value on the API and the worker (max 500) |
| `KS_SUPPLY_GROWTH_ENABLED` | 0 in every world | the gap loop (D-414): where a Composer decision shows content running out, or a planned demand or an ask finds no recipe left, the API records a count (a person's own one-a-day mark, no words), and the worker's scan and brief job notice the holes in the library and propose recipes within `KS_SUPPLY_GROWTH_DAILY_CAP`, every Scroll held for an operator's read. `0` or unset: nothing is recorded, scanned or asked. `1` turns it on. Set the same value on the API and the worker (the coordinator sets it on dev) |
| `KS_MADE_TO_ORDER_ENABLED` | 0 in every world | the one switch for the Scrolls made to order (D-436, #784): "You asked" (an ask order), "What if" and "Another perspective". Only `0` and `1` are accepted. Off, the API refuses to make one (an ask closes `budget_unavailable` with the limit `off`, a retry is `not_retryable`, a What if draft or choice is `made_to_order_off`, answered as 404 `SHARING_UNAVAILABLE`), and `GET /v1/account/features` says `madeToOrder: false`, so the app shows no way in. It is not a cap: the three caps below keep their own meaning. Set the same value on the API and the worker |
| `KS_SUPPLY_ASK_DAILY_CAP` | 20 in `local`, otherwise 0 | how many ask orders (a short Scroll made for one person's question, D-218) Quartermaster may make per UTC day for the whole world, counted from its own ledger apart from every other Create cap; 0 turns ask orders off, and a question from a Scroll then closes as `budget_unavailable` (max 500). Set the same value on the API and the worker |
| `KS_SUPPLY_QUICK_ANSWER_DAILY_CAP` | 20 in `local`, otherwise 0 | how many Quick answers (a short answer, checked by a second model but not a checked Scroll, about words a person selected in a Scroll; at most six paid model attempts each, D-253) the whole world may have per UTC day, counted from a ledger that names no person; 0 turns them off, and a person then sees an honest "not available" (max 5000). Set the same value on the API and the worker |
| `KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP` | 10 | how many Quick answers one person may ask per UTC day (1 to 100; D-253). Counted from the person's own rows, so Clear resets it; the world's cap still bounds the spend. Set the same value on the API and the worker |
| `KS_SUPPLY_ASK_PERSON_DAILY_CAP` | 5 | how many ask orders one person may have made per UTC day (1 to 100; D-218). Counted from the person's own requests, so Clear resets it; the world's cap still bounds the spend. Set the same value on the API and the worker |
| `KS_SUPPLY_SCENARIO_DAILY_CAP` | 20 in `local`, otherwise 0 | how many branches of content threads (a What if or an Another perspective) Quartermaster may order per UTC day for the whole world (D-049), counted from its own ledger apart from `KS_SUPPLY_CREATE_DAILY_CAP`; 0 turns scenario Create off, and choosing a direction then answers `budget_unavailable` (max 500). Read by the API only |
| `KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP` | 5 | how many branches one thread may have ordered per UTC day, what-ifs and perspectives together (1 to 100; D-158). It replaces `KS_SUPPLY_SCENARIO_THREAD_CAP`, which is no longer read. Read by the API only |
| `KS_PUBLIC_ORIGIN` | production: **required**; else `http://127.0.0.1:<PORT>` | the world's own origin (`https://app.<world>.knowscroll.space`, D-008): sign-in links point at `<origin>/redeem`, and cookie-authenticated POST/PUT/PATCH/DELETE and socket handshakes must carry this `Origin`. A bare origin; production requires HTTPS except on a loopback host (the release smoke test). HTTPS also makes the session cookie `__Host-ks_session` and Secure (`ks_session` otherwise) |
| `KS_MAIL_SENDER` | `agentmail` | how sign-in mail is sent. `agentmail` (production accepts nothing else) needs `AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID`. `fixture`: CI only, records each mail (to `KS_FIXTURE_MAIL_FILE`, JSON lines, when set); refused unless `NODE_ENV=test` and `KS_WORLD` is `ci` or `local` |
| `AGENTMAIL_API_KEY`, `AGENTMAIL_INBOX_ID` | required for `agentmail` | credentials (server: `/etc/knowscroll/secrets/shared/agentmail.env`, read by the API unit only). Never logged |
| `AGENTMAIL_TIMEOUT_MS` | 10000 (max 30000) | one send's whole exchange, response body included |
| `AGENTMAIL_BASE_URL` | `https://api.agentmail.to` | a different base only outside production (tests with a fake AgentMail); production refuses it |
| `KS_ALLOW_OPERATOR_SIGN_IN` | unset | exactly `1` lets operator-minted links (`dist/operator.js`) be redeemed; any other value is refused, and so is `1` in every world but `dev`, `stage`, `ci` and `local` (an allow-list: a production world under any name is refused) |
| `KS_OPERATOR_ACCOUNTS` | unset | who may use the operator routes and the Operator screen (D-044): comma-separated addresses, each exact or with one `*` in the local part, lower case, at most 20. Unset: on `dev` with operator sign-in on, the `KS_OPERATOR_SIGN_IN_PATTERN`; elsewhere nobody. A `*` is refused on `live`. Read when the API starts |
| `KS_NATIVE_SIGN_IN_BINDING` | unset (off) | exactly `1` lets native apps bind their links with a code challenge; off on every world until the native app ships, and while off `POST /auth/sign-in` with `codeChallenge` answers 422 (re-review N1; what must change before enabling it: `modules/identity/README.md`) |
| `KS_OPERATOR_SIGN_IN_PATTERN` | required with `KS_ALLOW_OPERATOR_SIGN_IN=1` | the disposable addresses operator links may open, as one address with at most one `*` in the local part and a literal domain (dev and stage: `*@test.knowscroll.space`); an operator link for any other address is refused when redeemed |

Every account request (`/v1/*`, checked by one guard in front of every route; opt-outs only through
`UNSCOPED_V1_ROUTES` in the contracts) must carry `X-KS-Scope: <accountId>:<privacyEpoch>` and every
Socket.IO handshake the same value in `auth.scope`; no credential is `401 UNAUTHENTICATED`, and a
claim that is missing or names another account or an older epoch than the presented session's is
refused with `409 SCOPE_MISMATCH` (handshake: `SCOPE_MISMATCH`). Every API answer carries `Content-Security-Policy: default-src
'none'; frame-ancestors 'none'; base-uri 'none'`, `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`; the web app's own policy is
set by Caddy (`ops/vps/ansible/roles/caddy/files/app-content-security-policy.txt`).

`KS_LIVE_PICTURES_ENABLED` (API; `0` or `1`, default `0`, #895, D-480): with `1` the document request carries the stored live code
programs of the revision to a client that declared `livePictures: 1` when it opened the exposure. The API refuses `1` outside the worlds
`dev`, `ci` and `local` (the process does not start: `KS_LIVE_PICTURES_ENABLED: refused_in_this_world`), whatever a settings file says.
Ansible writes it only for a world in `ks_v2_live_pictures_worlds`.

The API also opens one dedicated LISTEN connection (`application_name` `knowscroll-api-<world>-relay`)
and serves Socket.IO on `/socket.io` on the same port (D-008: Caddy proxies `/socket.io/*` with
WebSocket upgrade).

`GET /health` answers `{status: "ok", world, commit, artifact, migration, relay}`, where
`migration` is the newest applied migration name or `none` and `relay` is `listening` or
`reconnecting` (live hints paused; clients still catch up by revision). A 200 also proves the
database answers. Monitoring (S1.5) should alert when `relay` stays `reconnecting`. A retryable
failure (lock wait, timeout, deadlock, serialisation) answers 503 with `Retry-After: 1`.

## Operator sign-in (`node dist/operator.js issue-sign-in --email <address>` in the `api/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `KS_WORLD` | required | only `dev`, `stage`, `ci` or `local`; any other world is refused |
| `KS_ALLOW_OPERATOR_SIGN_IN` | required, exactly `1` | anything else is refused (checked at startup and again just before issuing) |
| `KS_OPERATOR_SIGN_IN_PATTERN` | required | as for the API; an address it does not match is refused (`address_not_allowed`) |
| `DATABASE_URL` | required | the world's database (credential) |
| `KS_PUBLIC_ORIGIN` | required | the origin the printed link points at |
| `KS_DB_STATEMENT_TIMEOUT_MS`, `KS_SCOPE_LOCK_TIMEOUT_MS` | 15000, 5000 | as for the API |

Prints the one-time link on stdout; diagnostic records go to stderr. Exit 0 issued, 1 refused or
failed, 2 usage. It creates or reuses a **disposable** account and refuses an address that signed up
by mail (`not_disposable`). Each issue writes an audit row in `ops.operator_sign_ins` (world, time,
`cli:<SUDO_USER or USER>`, account). Running it on a world: `docs/v2/operations/environments.md`.

## Operator content import (`node dist/operator.js content import-editorial --file <path>` in the `api/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `KS_WORLD` | required | only `dev`, `stage`, `ci` or `local`; any other world (live under any name) is refused before the database is touched |
| `DATABASE_URL` | required | the world's database (credential) |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 15000 | as for the API |

Admits an authored editorial Scroll (D-005): an `editorial-scroll.v1` JSON file, compiled and admitted
through scroll-model's admission path, stored as an immutable revision labelled `authored_editorial` with its
internal provenance in a separate table. The same file is the same revision (`unchanged`); a changed file is
a new revision. It needs no sign-in settings and touches no person's data (content is shared). One JSON line
on stdout (`outcome`, `assetId`, `revision`, `documentSha256`, `path`), diagnostics on stderr
(`content.scroll_admitted`; a refusal adds its stage and issue codes and paths, never source text). Exit 0
admitted or unchanged, 1 refused or failed, 2 usage. The release tree carries the starter at
`node_modules/@knowscroll/backend/dist/modules/content/starter/why-the-sky-is-blue.editorial-scroll.json`.

## Worker (`node dist/main.js` in the `worker/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | required | as above |
| `KS_DB_POOL_MAX` | 5 | pool size (pg-boss keeps its own small pool) |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 15000 | as above |
| `KS_SHUTDOWN_GRACE_SECONDS` | 20 | how long running handlers may finish after SIGTERM |
| `KS_SCOPE_LOCK_TIMEOUT_MS` | 5000 | longest wait for a personal-scope lock (the job is retried); must be below `KS_DB_STATEMENT_TIMEOUT_MS` |
| `KS_REASONING_PRODUCTION_ENABLED` | `0` | Worker-only nonpersonal Scroll supply grant (`0`/`1`). The database `scroll-supply` root must independently be enabled with the claimed generation. No provider activation. |
| `KS_REASONING_PROVIDER` | `none` | the reasoning harness's model provider (S2.2). `none`: every `propose` is refused (`provider_unavailable`) before anything is reserved. `minimax`: the MiniMax token plan; any other value is refused at startup |
| `MINIMAX_API_KEY` | required with `minimax`, otherwise unused | the token-plan key; must look like `sk-cp-…` (a pay-as-you-go key is refused: `invalid_format`). A credential: never logged, never in a problem message, never reaches the API (server: `/etc/knowscroll/secrets/shared/minimax.env`, an `EnvironmentFile=` of `ks2-worker@` only) |
| `KS_MINIMAX_MODEL` | `MiniMax-M3.1-Flash` | one of `MiniMax-M3.1-Flash`, `MiniMax-M3`, `MiniMax-M2.7`, `MiniMax-M2.7-highspeed` (`MiniMax-M3.1-Flash-Preview` is not on the token plan). Recorded on every attempt |
| `KS_MINIMAX_REQUEST_TIMEOUT_MS` | 240000 (max 300000) | one request's whole exchange; a timeout after the request left is `unknown`, never resent. `MiniMax-M3.1-Flash` thinks before it answers: a Scroll writer request took up to 126 s and a Planner request up to 225 s, so keep it at 240000 or more (the Planner needs 300000) |
| `KS_MINIMAX_QUOTA_FLOOR_PERCENT` | 25 (1–100) | both quota windows must have at least this much remaining before an attempt is dispatched; ambiguous quota fails closed. 0 is refused: it would switch the check off |
| `KS_REASONING_GLOBAL_REQUESTS_PER_DAY`, `KS_REASONING_GLOBAL_TOKENS_PER_DAY` | 300, 3,000,000 | daily caps (UTC day) for the whole process, counted from the minimal usage receipts |
| `KS_REASONING_ROLE_REQUESTS_PER_DAY`, `KS_REASONING_ROLE_TOKENS_PER_DAY` | 200, 2,000,000 | default daily caps per role, across universes (a role may declare its own) |
| `KS_REASONING_SCOPE_REQUESTS_PER_DAY`, `KS_REASONING_SCOPE_TOKENS_PER_DAY` | 60, 600,000 | daily caps per personal scope (one universe) |
| `KS_REASONING_BACKGROUND_SHARE_PERCENT` | 50 (0–100) | the share, in whole percent, of the global cap and of each person's cap (requests and tokens) that background roles (Jev, Cartographer, Planner: they run because a person read or swiped) may use together. The rest is kept for what a person asks for: What-if, a room ask, request matching, Scroll production. A background role past its share is refused as `budget_exhausted` (`background_global` or `background_scope`) and falls back: Jev to the deterministic ranking, the Cartographer to the rules, the Planner to its next run. 0 switches background roles off; 100 keeps nothing back (D-058) |
| `KS_REASONING_ROOM_ENABLED` | `0` | Residents may speak unprompted (v3 R-2, D-162). Read by the worker (the room scope's grant and the `rooms.cast-due`, `rooms.cast-pass`, `rooms.scene-due`, `rooms.scene-pass` and `rooms.summarise` consumers) and by the API (a message queues the resident check, a presence beat queues the look at a scene or a welcome, and a return after a long absence queues "while you were away", only when it is on). The database `rooms` root (`reasoning.production_scopes`) is enabled by migration 0071 and is the operator's fence. No provider activation |
| `KS_SCROLL_WRITER_ANTHROPIC_ENABLED` | `0` in every world | the Anthropic provider (#895, D-477): Claude Sonnet as the picture judge. (The writer's second arm, which it also gives, is ordered by nothing since D-526.) Worker and production operator. Dev only (`ks_v2_scroll_writer_anthropic_worlds`); with it on, `ANTHROPIC_API_KEY` is required |
| `ANTHROPIC_API_KEY` | none | a credential, required (and checked for shape: `sk-ant-` and 16 or more letters, digits, hyphens or underscores; an admin key `sk-ant-admin…` is refused) only when the switch is `1`; a key in a world whose switch is off is ignored and not even checked. In `/etc/knowscroll/secrets/shared/anthropic.env` (an optional `EnvironmentFile=-` of the worker unit; the API never receives it). Never printed, never logged. Problems: `ANTHROPIC_API_KEY: missing_or_wrong_type` / `invalid_format` |
| `KS_ANTHROPIC_MODEL`, `KS_ANTHROPIC_REQUEST_TIMEOUT_MS` | `claude-sonnet-5-5` (the only value), 240000 (1 to 300000) | the model (a closed list) and the whole-request deadline; a request that has left and has no answer by then is `unknown` and never sent again. The queue claim and the orphan sweep are sized by the 300 s ceiling |
| `KS_REASONING_ANTHROPIC_WRITER_REQUESTS_PER_DAY`, `…_TOKENS_PER_DAY` | 150, 3000000 | the Sonnet writer arm's own role cap (`content.scroll-writer.anthropic`), per UTC day; the production scope's and the world's caps still bound it |
| `KS_REASONING_PICTURE_JUDGE_REQUESTS_PER_DAY`, `…_TOKENS_PER_DAY` | 40, 400000 | the picture judge's own role cap (`content.picture-judge`) |
| `KS_SCROLL_SUPPORT_REPAIR` | `on` | the off switch of the writer stage's support repair (#895, D-487): `on` checks a draft's sentences that state a fact against their passages and sends the `unsupported` ones back once; `off` holds a take as it was held before D-484 (no check, no repair, a `support_repair_off` receipt). Only `on` and `off` are accepted. Worker and production operator. Ansible: `ks_v2_scroll_support_repair`, dev only |
| `KS_SCROLL_SUPPORT_REPAIR_CHECKER` | `minimax` | who checks a draft's sentences against their passages before a Scroll is held (#895, D-484): `minimax` is the library support check's role over MiniMax; `anthropic` is a text-only Sonnet check under `content.library-support-check.anthropic` and needs `KS_SCROLL_WRITER_ANTHROPIC_ENABLED=1` (else the worker refuses to start). Worker and production operator; both writer arms are checked by it |
| `KS_REASONING_SUPPORT_CHECK_REQUESTS_PER_DAY`, `…_TOKENS_PER_DAY` | 120, 1200000 | the Sonnet check's own role cap (`content.library-support-check.anthropic`), used only when the checker is `anthropic`; the production scope's and the world's caps still bound it |
| `KS_REASONING_STORY_REQUESTS_PER_DAY`, `…_TOKENS_PER_DAY` | none: both or neither; without them the worker ends every production job as `writer_unavailable`, and `content produce-scroll` refuses | the daily cap of the steps that make a `scroll-document.v4` (`content.story`, MiniMax, 32,000 output tokens a request; D-526), on top of the production scope's and the world's caps. One story asks 30 to 80 questions. Both also need `KS_LIVE_PICTURE_CHROME_PATH` and `KS_LIVE_PICTURE_FONT_DIR`: a worker with the caps and no fonts does not start. No world has the caps yet |
| `KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY`, `…_TOKENS_PER_DAY` | none: both or neither; without them `content live-picture make` refuses (`live_picture_writer_off`) | the live code writer's own role cap (`content.live-picture-writer`, MiniMax, 32,000 output tokens a request; #895, D-483), per UTC day, on top of the production scope's and the world's caps. Worker and operator. Ansible writes it for dev only (`ks_v2_live_picture_writer_worlds`: 100 requests, 3,000,000 tokens) |
| `KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS`, `KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS` | `120000`, `900000` (idle 10,000 to 240,000; ceiling 60,000 to 1,800,000 and not below the idle limit) | the live code writer's answers are streamed (#895, D-485): the call is `unknown` (never resent) when no byte arrives for the idle limit or the ceiling passes. They replace `KS_MINIMAX_REQUEST_TIMEOUT_MS` for that role alone. Worker and operator; the worker's orphan sweep waits the ceiling plus 120 s in a world that has the role's cap. Not set by Ansible: the defaults apply |
| `KS_LIVE_PICTURE_CHROME_PATH`, `KS_LIVE_PICTURE_FRAME_DIR`, `KS_LIVE_PICTURE_FONT_DIR`, `KS_LIVE_PICTURE_CHROME_NO_SANDBOX` | `/usr/bin/google-chrome`; required (no default); the frame folder; `0` | `content live-picture make` (operator only, #895, D-483): the Chrome to drive; the folder holding `live-frame.html` and `live-frame.js` (the web export, `/srv/knowscroll/dev/current/web`: the checker runs the very frame the web ships and finds the pen's two fonts there); where the two fonts are looked for when not there; and `1` to start Chrome without its own sandbox (off: use it only if the server cannot start Chrome otherwise, see `docs/v2/operations/scroll-production.md`). The command is refused outside `dev`, `ci` and `local` and where `KS_LIVE_PICTURES_ENABLED` is not `1` |
| `KS_MEDIA_ROOT` (API, worker and operator) | none | An absolute path to the folder that holds Reel MP4s. The API reads it to serve them at `/media/<digest>`; the content operator's Reel and Cutroom import commands write there. The painted room backdrops that also used it were removed in Rooms v6 |
| `KS_ROOMS_FEED_ENABLED` | `0` | Residents post finds about library assets and keep the room's memory current on a heartbeat (v3 R-8, D-248). Read by the worker only: with it on **and** `KS_REASONING_ROOM_ENABLED=1` the `rooms.feed-heartbeat` consumer (cron `*/10 * * * *`) is registered and each open room that has someone listening **and a person who has it open right now** gets a look every ten minutes (a room nobody has open is not looked at, so it costs nothing); either off, it is not. A look settles at most one find in each one-hour slot, and a find is rechecked against who is here right before it is posted. The calls are paid by the `rooms` scope as `ambient` roles, so the room scope's and the ambient share's caps bound them, and a look with nothing new, nothing due or nobody listening makes none. Off by default, also on dev, until an operator turns it on |
| `KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE` | 0.34 (0 to 24, two decimals) | What a room earns for its residents to spend unprompted for each human message in it: about one turn for every three messages (Rooms v6, #964, D-164 amended, design 5.5). Read by the worker, which spends by it, by the API, which publishes it in the room's limits, and by the rooms operator (`rooms feed`), whose look is bound by the same allowance. Unprompted turns available = floor(human messages x this + present-person-hours x `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR`) over the room's UTC day, less the unprompted turns already spent (a scene line, a reply, a find or a welcome). The 40 a day of D-164 is gone; 8 an hour for the room and one reply for every 3 messages stay as ceilings. Zero turns this source off |
| `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR` | 2 (0 to 24, two decimals) | What a room earns for each hour one person has it open (a lease renewed every 25 seconds, added over every person; two people for an hour is two hours). Read by the worker, the API and the rooms operator as above. Dev starts at these values, and the real spend is reported after a week on dev before they are changed |
| `KS_ROOMS_SCENE_QUIET_MINUTES` | 5 (1 to 1440) | A scene of the residents starts only after this many minutes without a human message (Rooms v6, #964, design 5.4). Read by the worker |
| `KS_ROOMS_SCENE_EVERY_MINUTES` | 15 (1 to 1440) | At most one scene begins in this many minutes in a room, counted from when the last one began, whatever became of it. After a scene residents wait for a person: nothing unprompted is said until a human message. Read by the worker |
| `KS_MATCHMAKER_MIN_GROUP` | 4 (2 to 20, at most `KS_MATCHMAKER_MAX_GROUP`) | The fewest readers the nightly match puts in one engine room (Rooms v6, #965, design 5.3). A group smaller than this is not made. Read by the worker |
| `KS_MATCHMAKER_MAX_GROUP` | 8 (1 to 20) | The most readers the nightly match puts in one engine room. More readers of one planet make a second room if enough are left. Read by the worker |
| `KS_MATCHMAKER_MAX_ENGINE_ROOMS` | 3 (1 to 20) | The most engine rooms one person is in at once, counting the invitations they have not answered. A person at the limit is not matched again until they leave one, and a "Not now" cannot be changed to a yes while they are at it. Read by the worker, and by the API, which checks a changed answer |
| `KS_MATCHMAKER_OPEN_AT` | 2 (1 to 8, at most `KS_MATCHMAKER_MIN_GROUP`) | How many people must say yes before an engine room opens (Rooms v6, #965, design 5.3). Before that nobody sees the room. Read by the API, where a yes opens the room, and by the worker, whose settle opens a room two people answered at the same moment |
| `KS_MATCHMAKER_INVITE_DAYS` | 3 (1 to 30) | How long an invitation to an engine room lasts. A room that has fewer yeses than it opens at when its invitations lapse is deleted, and nothing is left of it. Read by the worker |
| `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS` | 30 (1 to 365) | How many days a "Not now" keeps that room's topic from the person: they are not matched on it again until it lifts. The topic of a room a person leaves or is removed from is never lifted, and is not a setting. Written by the API when the answer is given, and read from the stored time by the worker (Rooms v6, #965, D-498) |
| `KS_MATCHMAKER_ROOMS_PER_NIGHT` | 5 (1 to 100) | The most rooms the nightly pass queues to be written, because a room nobody joins still cost the room writer's model call. The rest of the groups are matched again the next night. The operator's `matchmaker force` skips it. Read by the worker |
| `KS_ROOMS_RESTING_DELETE_DAYS` | 60 (1 to 3650) | How many days a resting engine room is kept before it is deleted and purged (the room rests after `RULES.engine.restAfterDays`, 21 quiet days). Read by the worker. Not a model cap |
| `KS_ROOMS_REEL_ENABLED` | `0` | The world has a Reel maker (cutroom-v2) behind "Make it a Reel" (Rooms v6, #966, D-500, design 5.7). Off, a Scroll card that has no Reel in the library says "Reels can't be made here yet", the ask is refused as `unavailable_here` and nothing is queued; a Reel the library already holds is still posted. On, the worker must hold `KS_CUTROOM_V2_URL`, `KS_CUTROOM_V2_TOKEN` and `KS_MEDIA_ROOT` (it refuses to start otherwise) and the dev, stage, ci and local worlds only. Read by the API (to say so) and by the worker (to say whether `rooms.reel-feed` may order; with the switch off the worker still serves it wherever it holds the engine's settings, but only follows what the engine holds, so a job running when the switch was turned off still ends and posts); on the server it is on in the worlds listed in `ks_cutroom_v2_worlds`. On dev the worker needs the drop-in that the `cutroom_v2` role writes (`--tags cutroom_v2`, then restart the worker) before it will start with this on. A request waits at most 12 hours in the queue before it ends as failed and counts for nothing; one the engine holds is never given up on while its attempt is open (after 3 hours it is only logged as slow); those two are constants (`domain/reels.ts`), not settings |
| `KS_ROOMS_REEL_PERSON_DAILY_CAP`, `KS_ROOMS_REEL_ROOM_DAILY_CAP`, `KS_ROOMS_REEL_WORLD_DAILY_CAP` | 2, 3, 20 (0 to 1,000) | The most Reels one person, one room and the whole world may ask cutroom-v2 for on one UTC day. Each counts the asks that need the engine (queued, being made or made) and a failure after the engine ran and finished its job (it was paid for), never a refused one, one that failed before the engine ran, or a Reel the library already held; an ask that joins a Reel already queued counts for the person and the room and not for the world. Over a limit the ask is refused with which one and its size ("You've asked for 2 Reels today", "This room has asked for 3 today", "Reels are resting today"). A cap of 0 rests that bound. They reset when the UTC day changes, not at a person's midnight. A Reel costs about $0.3 to $0.6 (D-464), so these are the owner's to change: dev's are `ks_v2_rooms_reel_person_daily_cap`, `ks_v2_rooms_reel_room_daily_cap` and `ks_v2_rooms_reel_world_daily_cap` in `ops/vps/ansible/group_vars/all.yml`. Read by the API and the worker. Not a model cap: cutroom-v2 spends its own budget and logs every job's cost |
| `KS_REELS_PUBLISH_UNAPPROVED` | `0` | `1` publishes a playable cut whatever cutroom-v2's own verdict was (#1063, D-517, amending D-466): the result's `approved` and `blocking_fails` are not findings, and every other check of the result and the file stays (job and request, done, title, fact sheet, shots, lines, size, length, profile, faststart, checksum). The provenance and the ledger keep the true verdict. Read by the **worker** and by the operator's `cutroom2` commands (follow, import and publish agree). On the server it is `ks_v2_reels_publish_unapproved` (dev only). A cut refused earlier stays refused |
| `KS_LIBRARY_REEL_ENABLED` | `0` | The worker orders a Reel for the oldest admitted factual Scroll that has none, when a turn of `rooms.reel-feed` ordered nothing for a room (#1063, D-517; room requests keep priority, and one job runs at a time). Read by the **worker** only. On, the worker must hold the engine's settings (`KS_CUTROOM_V2_URL`, `KS_CUTROOM_V2_TOKEN`, `KS_MEDIA_ROOT`) or it refuses to start (`KS_LIBRARY_REEL_ENABLED: needs_cutroom_v2`). It orders only while no attempt is in flight and the two caps below are not reached. To stop it set it to `0`: a job already running still ends and is published. On the server it is `ks_v2_library_reel_enabled` |
| `KS_LIBRARY_REEL_DAILY_CAP` | 0 (0 to 1,000) | The most cutroom-v2 attempts of the world that may be sent in one UTC day, counted from the ledger whoever ordered them (library, room or operator), so a restart does not reset it. 0 orders nothing. Read by the worker. On the server it is `ks_v2_library_reel_daily_cap` |
| `KS_LIBRARY_REEL_SPEND_CAP_USD` | 0 (0 to 100,000) | The most, in US dollars, that every cutroom-v2 attempt of the world may have cost in all (the sum of the costs the ledger recorded, test cuts and failed jobs included; an attempt whose engine ran and that has no cost, such as a failed job, counts at `UNREPORTED_REEL_COST_USD` = $0.6, the top of D-464's range). The library orders nothing once it is reached. Five sent requests in a row that ran the engine or that the engine turned away, with no Reel, all today, also stop it for the rest of the UTC day (`library_capped_failures`). 0 orders nothing. Read by the worker. On the server it is `ks_v2_library_reel_spend_cap_usd`: dev's 33.01 is the owner's $30 plus the $3.01 dev's earlier attempts count for (the $1.81 on record and two failed jobs at $0.6) |
| `KS_LIBRARY_REEL_TAKES` | 2 (1 to 10) | The most attempts one Scroll may have that ran the engine (its job ended) or that the engine turned away, before the library leaves it alone. A recipe whose job ended after the engine ran is also not ordered again until the next UTC day. Read by the worker. On the server it is `ks_v2_library_reel_takes` |
| `KS_CUTROOM_V2_URL`, `KS_CUTROOM_V2_TOKEN` | unset | cutroom-v2's address (plain http on loopback) and Bearer token, together or not at all. Read by the **worker** (the room Reel queue orders through them) and by the operator's `cutroom2` commands, and by no other process: the API never reads the token. On the server both come from `/etc/knowscroll/secrets/cutroom-v2/knowscroll.env` through a drop-in of the worker unit (role `cutroom_v2`, `ks_cutroom_v2_worlds`). The token is a credential: it is sent only as the `Authorization` header and no log, error or setting names its value. With them set the worker also needs `KS_MEDIA_ROOT` and reads `KS_FFPROBE_PATH` (`/usr/bin/ffprobe`) |
| `KS_REASONING_ROOM_GENERATION` | 1 | the generation of the `rooms` root the resident jobs run under (worker); it must match the database root |
| `KS_ROOMS_STARS_PER_DAY` | 3 | The most stars one room earns on a UTC day (v3 R-5, D-174), from 1 to 50. Read by the API, where the acts that earn a star are decided, and by the worker. Three is the design's anti-farm rule; a dev world may raise it so a journey can fill a constellation in a day. Not a model cap: no call is involved |
| `KS_ROOMS_PRIVATE_MAX_MEMBERS` | 20 (1 to 100) | The most people one private room holds, the maker included (Rooms v6, #963, D-497, design 5.2). A room that does not fit the maker and the friends they name is refused, and an invited person finds a full room full. Read by the API only. Not a model cap |
| `KS_ROOMS_PRIVATE_PER_MAKER` | 5 (1 to 50) | The most private rooms one person may make and keep: the next is refused as `limit_reached` until one is deleted (a room whose last member left counts as deleted; D-497). Read by the API only |
| `KS_ROOMS_INVITE_LINK_DAYS` | 7 (1 to 90) | How long a private room's invite link works (Rooms v6, #963, 5b). Read by the API only (a link is made with it, Rooms v6 5b) |
| `KS_REASONING_ROOM_REQUESTS_PER_DAY`, `KS_REASONING_ROOM_TOKENS_PER_DAY` | 100, 1,000,000 | daily caps for the nonpersonal `rooms` scope instead of the per-person caps: all rooms' residents speaking on their own spend from it. The global, role and ambient-share caps still apply. Asked turns are on the asker's own scope and never depend on it |
| `KS_REASONING_AMBIENT_SHARE_PERCENT` | 30 (0–100) | the share, in whole percent, of the global cap (requests and tokens) that ambient roles (residents speaking on their own) may use together, so the rest is always there for what a person asks for. 0 switches residents off, 100 keeps nothing back |
| `KS_REASONING_PRODUCTION_REQUESTS_PER_DAY`, `KS_REASONING_PRODUCTION_TOKENS_PER_DAY` | 200, 3,000,000 | daily caps for the nonpersonal production scope (`scroll-supply`) instead of the per-person caps: seeding the library takes about 70 writer requests and 1.4M tokens, and Create jobs add more. The global and role caps still apply, and the worker and the production operator commands both use these |
| `KS_SCROLL_PRODUCTION_GENERATION` | 1 | the production scope generation the `content.produce-scroll` and `content.produce-answer` consumers work under; it must match the database root |
| `KS_SUPPLY_CREATE_DAILY_CAP` | 20 in `local`, otherwise 0 | how many shared Scroll productions Quartermaster's Create may start per UTC day for people's asks (the worker commissions for an ask the resolver finds without a production; the API takes the request itself); 0 turns Create off, and a request for missing supply then closes as `budget_unavailable`. Set the same value on both processes (max 500) |
| `KS_SUPPLY_PLANNER_CREATE_DAILY_CAP` | 5 | the part of that cap the Planner's demand may use (see the API row); the worker counts the Planner's productions against it |
| `KS_SUPPLY_GROWTH_DAILY_CAP` | 10 | the day's cap on new Scrolls from stored recipes (see the API row); the worker counts them against it |
| `KS_SUPPLY_GROWTH_ENABLED` | 0 | the gap loop's switch (see the API row): the scan and the brief job return at once while it is `0`; the brief job also needs `KS_REASONING_PRODUCTION_ENABLED=1` |
| `KS_MADE_TO_ORDER_ENABLED` | 0 in every world | the switch of the Scrolls made to order (see the API row, D-436). Off, every `content.produce-answer` job and every `order-…` job of `content.produce-scroll` ends as skipped (`made_to_order_off`, never retried, no paid request), a waiting What if draft closes `could_not_suggest` and a what-if's short answer ends unavailable with no model call, the branch resolver sends no further take, and a waiting ask order's request closes `budget_unavailable` (limit `off`) |
| `KS_SUPPLY_GAP_DEPTH_TARGET` | 6 (3 to 50) | how many released explanations a planet should have before the gap loop stops calling it shallow (the one value the depth rule reads; the floors of three explanations and two facets are fixed). The worker reads it |
| `KS_SUPPLY_GAP_MAX_ROUNDS` | 3 (1 to 10) | the gap loop's circuit breaker (D-414): a commissioned gap whose take an operator rejected, or whose recipes all ended without a release, is tried again and a failed production round is counted; at this many the gap is rejected as `production_rejected`. The worker reads it |
| `KS_TOPIC_GROWTH_ENABLED` | 0 in every world | topic growth's own switch (D-422): the scheduled `content.grow-topics` step (candidate pages found from the links of research pages already accepted for recipes, a model's placement of one under an existing system, admitted by code as a topic that is not servable until the library has released supply for it) runs only while this **and** `KS_SUPPLY_GROWTH_ENABLED` are `1` and `KS_REASONING_PRODUCTION_ENABLED=1`; off, it reads no page, asks no model and writes nothing. The worker reads it |
| `KS_TOPIC_GROWTH_MAX_PER_SYSTEM` | 12 (1 to 500) | the one size limit of topic growth (D-422): a system that holds this many topics, servable or not, is offered no more, so a system never grows past what a person can read. The worker and the operator's `content propose-topic` read it. New systems are the owner's and are never made by growth. The step also stays within `KS_SUPPLY_GROWTH_DAILY_CAP` |
| `KS_RESEARCH_SEARCH_ENABLED` | `0` in every world | web search for new research pages (#895, D-013): when the gap loop's brief pass is about to ask the brief role about a shallow planet or an empty facet that has no unused eligible page, it searches Serper for pages on the research host list (one `site:` query per host, at most four queries and six page fetches a run, once a UTC day for a planet) and code fetches and counts every result before it may be a candidate. Off, the pass does exactly what it did before and nothing is read, sent or written. The worker reads it, and the operator's `content find-pages` in the shell it runs in. Needs `SERPER_API_KEY` and a cap above 0 |
| `KS_RESEARCH_SEARCH_DAILY_CAP` | 0 (0 to 500) | the searches (provider calls) a UTC day may hold, the gap loop's and an operator's together, counted from the ledger (`content.research_searches`) so a restart cannot reset it; every row counts, whatever its state, because a call that may have left may have spent a credit. 0 searches nothing even with the switch on |
| `SERPER_API_KEY` | none | a credential, required (and checked for shape: 20 to 128 letters, digits, hyphens or underscores) only when `KS_RESEARCH_SEARCH_ENABLED=1`; in `/etc/knowscroll/secrets/shared/serper.env`, a drop-in of the worker unit of the worlds that may search (`ks_v2_research_search_worlds`). Never printed, never logged; the API never receives it. The worker refuses to start with search on and no key |
| `KS_SERPER_TIMEOUT_MS` | 15000 (1 to 30000) | covers one search's whole exchange; a request that has left and has no answer by then is `unknown` and never sent again |
| `KS_REASONING_MAX_REQUEST_BYTES` | 262144 (max 262144) | largest request body; a larger one is refused (`request_too_large`) before anything is written |
| `KS_REASONING_REQUEST_RETENTION_HOURS` | 48 (max 720) | how long the protected request bytes are kept before the scheduled purge deletes them |

A reservation charges one request and `request bytes + max output tokens` tokens against all three
caps (and, for a background role, against its share of the global and the person's cap); the provider's
reported usage replaces the estimate at settlement. Details:
`packages/backend/src/reasoning/README.md`.

## Worker operator (`node dist/operator.js reasoning …` in the `worker/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `KS_WORLD` | required | world name (in diagnostics and the connection's `application_name`) |
| `DATABASE_URL` | required | the world's database (credential) |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 30000 | per-statement timeout |

Subcommands: `reasoning write-off --attempt <uuid> --reason <text>`, `reasoning unknown [--limit n]`,
`reasoning sweep-dispatched [--older-than-seconds n]`, `reasoning purge-expired`, `reasoning rejected [--limit n | --attempt <uuid>]` (refused answers of Scroll production, kept 30 days). It needs no provider key and no `KS_PUBLIC_ORIGIN`. One JSON result line on
stdout, diagnostic records on stderr. Exit 0 done, 2 refused or not applicable, 1 failure. The API
tree's `dist/operator.js` is a different command (`issue-sign-in`). Running it on a world:
`docs/v2/operations/environments.md`.

## Journey inspector (`node dist/operator.js journey …` in the `worker/` tree)

`KS_WORLD` and `DATABASE_URL` only. Read-only; it prints IDs, states, codes and times. See
`docs/v2/operations/looking-at-the-system.md`.

## Library production operator (`node dist/operator.js content …` in the `worker/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `KS_WORLD` | required | only `dev`, `stage`, `ci` or `local`; refused before the database is touched |
| `DATABASE_URL` | required | the world's database (credential) |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 15000 | as for the API |

`produce-library [--only <keys>] [--dry-run]` sends the `content.produce-scroll`
jobs of recipes that need one, and `production-status [--only <keys>]` lists every recipe's standing.
Neither calls a provider or needs a key. `admit-continuity [--dry-run]` admits the library plan's series and
related moves between published Scrolls (D-059); it also needs only `KS_WORLD` and `DATABASE_URL`. `produce-scroll --topic <key> [--take <1-3>] [--dry-run]
[--resume]` runs one job directly and needs the worker's reasoning variables
(`KS_REASONING_PROVIDER=minimax`, `MINIMAX_API_KEY`, `KS_REASONING_PRODUCTION_ENABLED=1`,
`KS_SCROLL_PRODUCTION_GENERATION`, and the production caps). One JSON line on stdout, diagnostics on
stderr. Exit 0 done, 2 refused or not applicable, 1 failure. Steps: `docs/v2/operations/scroll-production.md`.

`scenes backfill-looks [--dry-run] [--limit <1-1000>]` gives worlds projected before looks existed their look (D-102): one
`scenes.backfill-looks` job for each universe that lacks some, which the worker runs under that universe's lock. Needs
only `KS_WORLD` and `DATABASE_URL`, calls no provider and moves no slot, seed, family or anchor. Run it once after the
release that adds the table is on the world, with `--dry-run` first; run it again while it reports `"more":true`. Run it from the world's worker tree as the other operator commands are (`docs/v2/operations/environments.md`).

`geography backfill-groups [--dry-run] [--limit <1-1000>]` groups the stars that formed before grouping existed, at once (#871, D-446): one
`geography.backfill-groups` job for each universe that has a star no group holds, which the worker runs under that universe's lock
by the code a Cartographer run uses, with no model and no run (a new group takes its first star's name until it gains a star). Needs
only `KS_WORLD` and `DATABASE_URL`, calls no provider and moves nothing already grouped. Run it once after the release that adds the
groups is on the world, with `--dry-run` first; run it again while it reports `"more":true`. Run it from the world's worker tree as the other operator commands are (`docs/v2/operations/environments.md`).

## Migrate (`node dist/migrate.js` in the `api/` tree)

| Variable | Default | Meaning |
|---|---|---|
| `KS_WORLD` | required | world name (in diagnostics and the connection's `application_name`) |
| `DATABASE_URL` | required | a role that owns the world's schemas |
| `KS_DB_STATEMENT_TIMEOUT_MS` | 900000 | per-statement timeout for migrations |

Applies pending migrations from the static registry, installs or upgrades pg-boss's `pgboss`
schema, applies every declared queue's policy, rebuilds the `ops` views that read pg-boss's tables and
grants the read-only `ks2_ops_reader` role the views (a missing role is only a `migrate.warning`). Exit 0 means the database is ready for this
release. Migrations are forward-only; recovery is restoring the verified pre-migration backup
(CF-27).

## Exit codes and signals

API and worker exit 0 after a clean stop on SIGTERM/SIGINT, and 1 on invalid configuration,
failed start, failed or overdue stop, or an unhandled error. Output is JSON diagnostic records on
stdout only (journald), one per line.

`KS_PLANNER_ENABLED` (worker, 0/1; default 1 in world `local`, otherwise 0; dev sets 1): run the personal
Planner. With `MiniMax-M3.1-Flash` it needs `KS_MINIMAX_REQUEST_TIMEOUT_MS=300000`. Disabled jobs remain blocked without model reservation; explicit typed
`RequestPlanner` with `resumeRunId` resumes the same business run. This does not alter reasoning
caps, quota or failure-brake policy and does not grant permission to use the #232 allowance.

`KS_COMPOSER_POLICY` (API and worker, `v0`, `v1`, `v2` or `v3`, default `v0`; any other value is refused at start): the Composer policy
that new decisions are made under (D-190, D-408, D-420). `v2` (#674) never offers an explanation the person has already met while anything
unseen is eligible; run `composer replay-policy` on the world's stored decisions before setting it. `v3` (#674) keeps that and adds retrieval lanes
fed by the person's long-term interest, interest and format learned with pooling, and a logged 5% format exploration; dev stays `v2` until its replay has been read (`v3` is test-only in the simulation lab). Before a world sets it, run `evidence rebuild-interest-rollups` once (docs/v2/operations/environments.md, "Switching Composer policy v3 on"). The API ranks a navigation under it and the worker ranks the buffer under it, so
set both processes of a world alike (they read one environment file). The numbers of `v1` were chosen from `composer replay-policy` on dev (D-190), and dev sets `v1`; other worlds stay `v0` until they
are set. A stored decision replays under the policy it names,
whatever this is set to, so switching back and forth strands nothing, and `composer replay-policy` always replays every policy.

`KS_CONTENT_AUTO_RELEASE_ENABLED` (worker, 0/1, default 0 in every world; any other value is refused at start): the kill switch of the release policy of held
library Scrolls (#674, D-418). Off, `content.sweep-release-policy` finishes having read nothing. On, it releases a held Scroll of a topic a person approved when
the answer check and the library support check of this build's checker version passed and nothing is sensitive, through the review gate as `policy:<name>`.
`KS_CONTENT_AUTO_RELEASE_DAILY_CAP` (worker, 1 to 500, default 5): the most Scrolls it releases per UTC day. Set the switch to `0` and restart the worker to stop it;
`content policy withdraw` takes a released Scroll down. Neither is set by the Ansible role: a world stays off until its environment file sets the switch.

`KS_JEV_ENABLED` (worker, 0/1, default 0): enable Jev, the optional semantic assessment run by the
Composer `composer.prepare-buffer` job on the shared reasoning harness. Set it to 1 on dev. It needs a
configured reasoning provider; without one Jev is simply absent and buffers are still prepared. It does
not change reasoning caps, quota or failure-brake policy. Jev is a background role: it spends only its
share (`KS_REASONING_BACKGROUND_SHARE_PERCENT`), and it asks about a candidate at most once in 30 minutes
per person and subject, and at most once per 10 minutes per subject (D-058).
