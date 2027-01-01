# @knowscroll/worker

## Follow accepted work

The API commits a durable request and its required pg-boss job together. This process consumes
that job, rechecks the operation's current authority and commits its effects. A queue delivery
is not permission to use an old account, epoch or model attempt. Start with
[Account deletion](../../packages/backend/src/modules/identity/README.md#account-deletion-d-043)
for a journey that includes retries and receipt recovery.

[src/main.ts](src/main.ts) owns process startup and shutdown; [src/jobs.ts](src/jobs.ts) lists
the consumer registry, whose wiring and consumers are one file per module in `src/modules/`. [src/operator.ts](src/operator.ts) dispatches explicit operator commands.
The command sections below explain which commands can call providers or spend money.

Run `pnpm --filter @knowscroll/worker test` from the root for unit fixtures. Database and
installed-process checks use the [integration suite](../../tests/integration/README.md).
Configuration, feature flags and provider grants are separate requirements; see
[runtime configuration](../../docs/v2/engineering/runtime-configuration.md). No provider call is
needed to read this module or run its unit fixtures.

## Startup and schedules

The worker starts pg-boss as a `consumer`, builds the Nest context and registers every consumer of
its explicit registry (`src/jobs.ts`). It creates and removes no schedule. Recurring schedules belong
to `dist/migrate.js` (`applyQueueDeclarations`), which registers each declared queue's schedule and
deletes the schedule of any queue that is no longer declared (logged as `jobs.schedule_removed`),
once per deploy while the old release is quiesced. A transient database error therefore fails the
migrate, which the deploy reports before the new release starts, and never a running worker.
Status: implemented and covered by `tests/integration/infrastructure/jobs.test.ts` against real
PostgreSQL.

## Clear exploration maintenance

Related: #345.

The explicit consumer registry includes `identity.clear-exploration`. Its IDs-only payload
locates an existing account-lifetime operation; durable core_done determines whether the
worker may obtain core-removal authority or only exact-set accounting authority. Selective
removal uses the complete verified owner registry and preserves every Saved/place/Social
row. Accounting retries cannot run a broad eraser or dispatch paid work. On a final handler
failure the consumer tries to record a coarse completion_unverified failure. The separate
`identity.recover-clear-operations` scheduled consumer reconciles durable due operations if that
write also fails, or if a final delivery expires or is lost before the handler can run its catch.
Identity bounds each recovery wave, rechecks exact operation authority and live delivery state,
and commits the recovery marker with its fixed-queue wake. Completed operations can recover
only their due exact-set accounting cleanup; they never reacquire core-removal authority.

The Clear core callback is the closed `eraseCurrentExploration` runner from the actual backend
erasure root. It runs the schema inventory, runs the real registry's owner removals and marks that
exact Clear transaction only after every owner reports `completed`. The worker accepts no
caller-provided registry or lookalike callback as lifecycle proof. Exact-set accounting and
recovery retain their separate existing authority; they cannot reacquire core removal.

This composition requires the durable core from PR #348 and the reviewed current lifecycle/schema
prerequisites; older installed schemas or an incomplete lifecycle cannot be certified by wiring.
Actions installed-release fixtures exercise the normal API and worker with disposable data
and no provider. Actual dev/stage privacy journeys require separate deployment evidence.

## Account deletion and export (D-043)

Related: #246.

The registry also holds `identity.delete-account` (erases one accepted account deletion in one transaction
through `eraseCurrentAccount`), `identity.recover-account-deletions` (every five minutes: hands pending, due
deletions back to the queue) and `identity.build-export` (builds one export file through
`exportCurrentPerson`). On a final failed delivery the consumer marks the receipt `needs_retry` (deletion) or
the export `failed`, best effort: the recovery cron and a retry are the other ways out. Their payloads are IDs
only (the operation or export id, never a person), and the logged outcomes carry no account, universe or
receipt id. The sweep `identity.sweep-sign-in-records` also retires exports.

## Quiet sweep (v3 U-3, #467, D-104, D-105)

The registry holds `geography.sweep-quiet` (every 15 minutes: the oldest 100 places whose `quiet_check_at` has passed are looked at, across universes; the places of
each universe that can be settled go to `geography.settle-quiet` jobs of at most 32 places in the same transaction, those of a universe a run holds wait 5 minutes and those of any other a day, in pages of 500 up to 100 pages a pass, D-416) and
`geography.settle-quiet` (the named places of one universe: a short transaction under the personal root that reads only their topics and applies only the activity changes current support implies). Both are rules only: no model call, no ledger run, no network
wait. Both follow `KS_CARTOGRAPHER_ENABLED`. The settle runs as a system actor and rechecks the account, epoch and recording generation
itself; it stands aside while recording is paused or a Cartographer run holds the universe. Logs `geography.quiet_swept` (count handed
over) and `geography.quiet_settled` (outcome code and places changed). Status: implemented, covered by
`tests/integration/modules/quiet-sweep.test.ts`; not yet runtime-verified on dev.

## Maps that wait (D-522)

`geography.build-waiting-maps` starts a Cartographer run for everybody who has the Universe and whose reading waits for a map, which is what
somebody has who was without the Universe. The API queues it when a save gives the Universe to somebody, and it runs every 15 minutes. It follows
`KS_CARTOGRAPHER_ENABLED` and logs `geography.waiting_maps_started` (a count).

## Visit list refresh (#241, D-047)

The `scenes.project` consumer calls Social's `REFRESH_VISIT_PUBLICATION` after it has projected a universe, so
planets formed after a person chose their systems reach the friends who may visit. It runs as a system actor
in its own transaction (`social.refresh-visit`), rechecks the universe and epoch itself, does nothing for a
universe that shares nothing, and writes nothing when the list is unchanged. A failure retries the job; the
projection that already committed is not repeated. No queue of its own, no model call and no network wait.

Background worker: a Nest application context with no network listener. pg-boss claims jobs for
the queues in the explicit consumer registry (`src/jobs.ts`); nothing is discovered by
decorators. HTTP guards never run here, so every consumer's use case rechecks authority itself
under `withPersonalScope`.

| File | Role |
|---|---|
| `src/main.ts` | Validate config → database → Nest context → pg-boss (`consumer` role) → register consumers; on SIGTERM drain (bounded) → close context → close pool, exit 0 |
| `src/worker.module.ts` | Composition root: database, `withPersonalScope`, consumer wiring |
| `src/jobs.ts`, `src/modules/` | Explicit consumer registry (`jobs.ts` is the ordered list, each module has its file): `evidence.apply-action` → `applyActionEvidence`; `evidence.project-scroll-reading` → `projectScrollReading` (qualifies a reading, commits an evidence revision, hints the account); `identity.sweep-sign-in-records` |

Variables: `docs/v2/engineering/runtime-configuration.md`.

`node dist/operator.js content import-cutroom-reel --run <approved uuid> --script <greenhouse|seasons-v5|tides-v4>`
imports approved existing output at no spend. Required worker-only settings: `KS_WORLD`, `DATABASE_URL`,
`KS_MEDIA_ROOT`, `KS_CUTROOM_ORIGIN` (HTTP loopback only), `KS_CUTROOM_ARTIFACT_ROOT`; optional
`KS_FFPROBE_PATH` defaults `/usr/bin/ffprobe`. Only dev/stage/ci/local operator worlds are accepted.
The worker unit alone receives `SupplementaryGroups=ks-pool`; the API receives no Cutroom origin or
artifact access group. This importer sends nothing to Cutroom. `--fixture` additionally requires ci/local and
a disposable `ks_it_*`/`knowscroll_fixture_*` DB, and marks content visibly. Operator output is one
sanitised result line; external errors never log URLs/paths/response text. Failed copy/probe/admission
can leave an unreferenced object; never delete referenced bytes during rollback.

`node dist/operator.js content cleanup-old-scrolls (--dry-run | --run)` (`src/old-scroll-cleanup*.ts`, #791, D-437) removes every
`scroll-document.v1` and `scroll-document.v2` Scroll from the database, and everything that points at them, keeping accounts, document v3
Scrolls and Reels. Exactly one flag is required. It clears every account's exploration history with the product's own Clear, then removes
the rest in one transaction, the modules' parts in the order of `REMOVALS` (rooms, scenarios, social, experience, feedback, content). It
prints one JSON summary of counts and ids and refuses outside `local`, `ci` and `dev` before it reads the database settings. Stop the
worker first; the steps are in `docs/v2/operations/scroll-cleanup.md` and the guard exemption in the content README.

`node dist/operator.js journey <id>` and `journey --account <accountId>` (`src/journey-operator.ts`, #248) print one
record's timeline across modules, read from the `ops` views: IDs, states, codes and times only. `--json` prints one
JSON line. Exit 0 found, 2 not found or bad usage, 1 failure. Read-only; it needs only `KS_WORLD` and `DATABASE_URL`.
Runbook: `docs/v2/operations/looking-at-the-system.md`.

`node dist/operator.js reel <check|order|follow|receive|status|write-off|settle> …` orders Reels from
Cutroom and brings them in (`src/reel-operator.ts`; the use cases and the guarantees are in
`packages/backend/src/modules/content/README.md`, "Reels from Cutroom"; the runbook is
`docs/v2/operations/cutroom-and-spend.md`). Settings: the import settings above plus the shared pool,
which is `KS_POOL_DATABASE_URL` or, by default, the world's own `DATABASE_URL` pointed at
`knowscroll_pool`. Only `reel order --until video` can spend, only through a claim in the pool, and
only up to the ceiling, which must be Cutroom's own 75 cents. The worker service registers no Reel job:
every step is an operator command. Output is one JSON line per result; exit 0 done or under way, 2
refused or not ready yet, 1 failure.

`node dist/operator.js cutroom2 <order|resend|follow|import|publish|status|write-off|adopt-test> �` brings Reels from cutroom-v2 in
(`src/cutroom2-operator.ts`, #911; the guarantees are in `packages/backend/src/modules/content/README.md`, "Reels from
cutroom-v2"). Settings: `KS_WORLD`, `DATABASE_URL`, `KS_MEDIA_ROOT`, `KS_FFPROBE_PATH`, `KS_CUTROOM_V2_URL` (plain http on
loopback) and `KS_CUTROOM_V2_TOKEN` (sent only as the Bearer token, never logged; on the server both are in
`/etc/knowscroll/secrets/cutroom-v2/knowscroll.env`). `order` and `resend` are the only commands that send anything to cutroom-v2 (one POST of stored bytes, #912, D-473) and so spend;
the others only read it. The runbook is `docs/v2/operations/cutroom-v2-reels.md`. `adopt-test` works only in worlds `ci` and `local`. The operator's commands register no job.

The worker service itself now orders Reels for rooms (Rooms v6, #966, D-500). `rooms.reel-feed` (cron every minute, and queued by a first ask; one consumer) first follows whatever attempt the ledger holds in flight, whoever ordered it (a room deleted mid-job, an operator's order), follows what cutroom-v2 holds for each request, imports and publishes an approved cut as `cutroom2 follow` does, posts the Reel or a failure card to every room that asked, and, when the engine holds nothing, orders the oldest queued recipe through Content's `ORDER_REEL_FOR_RECIPE`: one order at a time in the world, `engine_busy` leaves it queued. It calls no model and runs in no person's scope. It is served wherever the worker holds the engine's settings; with `KS_ROOMS_REEL_ENABLED` off it only follows (it orders nothing), so a job that was running when the switch was turned off still ends and posts. Without the engine's settings it is not served, and `cutroom2 follow` must be run by hand. **The worker reads the cutroom-v2 settings** (`KS_CUTROOM_V2_URL`, `KS_CUTROOM_V2_TOKEN`, `KS_MEDIA_ROOT`, `KS_FFPROBE_PATH`, all optional; the URL and token only together, only in a world that may order); the API never does. With `KS_ROOMS_REEL_ENABLED=1` and no URL the worker refuses to start. The three limits (`KS_ROOMS_REEL_PERSON_DAILY_CAP`, `KS_ROOMS_REEL_ROOM_DAILY_CAP`, `KS_ROOMS_REEL_WORLD_DAILY_CAP`, 0 to 1,000) are read by the worker as by the API, so a mistyped value fails both. On the server the unit gets the URL and token from the drop-in `/etc/systemd/system/ks2-worker@<world>.service.d/cutroom-v2.conf`, which the `cutroom_v2` Ansible role writes (`--tags cutroom_v2`, then restart the worker). The test is in `src/jobs.test.ts`; the module's account is in `packages/backend/src/modules/rooms/README.md`, "Make it a Reel". Output is
one JSON line per result; exit 0 done or under way, 2 refused or not ready yet, 1 failure.

The composition root binds `PRODUCTION_REASONING_HARNESS` and `WITH_PRODUCTION_SCOPE` separately
from the personal harness. Nonpersonal Scroll supply requires explicit worker configuration and
the database root enabled/generation gate; both default disabled. Shared sweep/purge/operator
maintenance still records and resolves production liabilities while production is disabled.

The Scrolls made to order (an ask order, a What if, an Another perspective) are switched off in every world by `KS_MADE_TO_ORDER_ENABLED` (D-436, #784): while it is not `1`, the consumers below end every `content.produce-answer`
job, and every `order-…` job of `content.produce-scroll`, as skipped (`made_to_order_off`: a complete delivery, never retried, no run or paid request), and the scenario steps ask no model (a waiting draft closes `could_not_suggest`, a short answer ends
unavailable, the branch resolver sends no further take). Library recipes are not affected. They also have no writer (the v1 writer is deleted, #818, D-443): with the switch on, an `order-…` job ends as `rejected` with `made_to_order_unavailable` before any research or request.

The `content.produce-scroll` and `content.produce-answer` consumers (`src/production-jobs.ts`, #239, D-267) run the production use case for
one recipe and take per delivery, with resume, so a redelivery continues the same business run. It is
registered only when `KS_REASONING_PRODUCTION_ENABLED=1`; otherwise jobs wait in the queue. The
`supply.resolve-request` consumer advances a person's request (a free-text match, the scope step of a question asked from a Scroll, the wait for
production or for an ask order, binding) with the personal reasoning harness. `KS_SUPPLY_ASK_DAILY_CAP` and `KS_SUPPLY_ASK_PERSON_DAILY_CAP` (default 0 outside `local`, and 5) cap the ask orders it may commission (D-218). `KS_SUPPLY_CREATE_DAILY_CAP` caps the
productions Create may start per UTC day for people's asks (default 20 in `local`, 0 elsewhere);
`KS_SUPPLY_PLANNER_CREATE_DAILY_CAP` (default 5) caps the Planner's demand apart from it. `KS_SUPPLY_GROWTH_DAILY_CAP` (default 10) caps the new Scrolls Create may start from recipes stored in the database (D-412), counted apart from both; each is held for an operator's read.

Two consumers belong to the gap loop (#674, D-414, `src/growth-jobs.ts`), both crons registered on every worker and both returning at once while `KS_SUPPLY_GROWTH_ENABLED` is off (the default in every world). `supply.scan-gaps` (every fifteen minutes, SQL only, no model) counts the readers' marks, finds the holes in the library and merges them into `supply.gaps` under one advisory lock. `supply.brief-gap` (twice an hour, background class, one pass at a time; it also needs `KS_REASONING_PRODUCTION_ENABLED=1`) works on at most three of the most pressing gaps, asks the brief role through `content propose-recipes`' path and commissions production of what code accepts within `KS_SUPPLY_GROWTH_DAILY_CAP`, with a claim long enough for every attempt of a pass at the provider's largest deadline; every Scroll it makes is held for the operator's read. `KS_SUPPLY_GAP_DEPTH_TARGET` (default 6, 3 to 50) is the one value the depth rule reads and `KS_SUPPLY_GAP_MAX_ROUNDS` (default 3) the one the circuit breaker reads. The brief pass holds a session advisory lock, so two passes never overlap (a second returns `busy`). They log `supply.gaps_scanned` and `supply.gaps_briefed` with counts. Where `KS_RESEARCH_SEARCH_ENABLED=1`, a daily cap above 0 and `SERPER_API_KEY` are set (#895; off everywhere by default), the brief pass also looks for new research pages by web search before it asks the brief role about a shallow planet or an empty facet with no unused eligible page, once a UTC day for a planet and only on the research host list (it logs `content.pages_found`: counts and codes); `node dist/operator.js content find-pages --topic <planet> [--facet <facet>] [--dry-run]`, `content search-ledger` and `content search-settle` are the operator's side (`src/research-search-operator.ts`). A failure of search never stops the pass, and its claim time covers it. Where search is on, a shallow planet that still has no fresh page after the look (an eligible page found by search that no recipe of the planet uses) is not briefed (D-458): the gap stays open, nothing is spent, and the pass logs `supply.gaps_briefed` with outcome `no_fresh_pages` and the count; thin planets, empty facets and demand are unchanged. The API and the worker both record the signals a decision or a demand carries in their own transactions, so `KS_SUPPLY_GROWTH_ENABLED` must be the same on both. `node dist/operator.js supply gaps [--status ...]` lists the gaps and `supply gaps settle --key <hex> [--reopen | --close]` settles a blocked one, only after its unknown attempt is settled in the ledger (`src/supply-operator.ts`).

The same grant runs the support check of a held library Scroll (#674, D-415): `content.check-library-support` checks one revision's sentences (role `content.library-support-check`, background class, at most eleven requests, a 3,700 s claim, one job for a revision and checker version at a time) and `content.sweep-library-support`, a cron every ten minutes, hands over the held revisions that have no result (the delivery that holds a Scroll also sends its check at once). Both are registered with the production consumers and log `content.library_support_checked` and `content.library_support_swept` with a recipe key, a code and counts. It informs the operator's read and releases nothing.

`content.sweep-release-policy` (`src/release-policy-jobs.ts`, #674, D-418) is the release step of the release policy: a cron every ten minutes that releases a held library Scroll the policy allows (a new asset, a topic a person approved, nothing sensitive, an answer check and a library support check of this build's checker version that passed) through the review gate, as `policy:<name>`, within a per-day cap. It calls no model and no provider, so it is consumed by **every** worker, with or without the production grant. It is **off in every world**: `KS_CONTENT_AUTO_RELEASE_ENABLED` (`0`/`1`, default `0`) is the kill switch (with it off the job finishes having read nothing), and `KS_CONTENT_AUTO_RELEASE_DAILY_CAP` (default 5, 1 to 500) bounds the releases of a UTC day, counted from the review rows. Set `0` and restart the worker to stop it. It logs `content.release_policy_released` (the topic and the revision) for each release and `content.release_policy_swept` (a count, an outcome and the commonest hold) for a pass, only while the switch is on.

One consumer grows the topic catalogue (#674, D-422, `src/topic-growth-jobs.ts`): `content.grow-topics` (twice an hour at :24 and :54, background class, one pass at a time) reads the links of
research pages already accepted for recipes, proposes a place for at most one candidate through the production harness (role `content.topic-proposal`), and lets code admit it as a topic under an existing
system that is not servable until the library has released supply for it. It is registered on every worker and does nothing unless `KS_SUPPLY_GROWTH_ENABLED=1` **and** `KS_TOPIC_GROWTH_ENABLED=1`
(both off in every world) and `KS_REASONING_PRODUCTION_ENABLED=1` hold; it stays within `KS_SUPPLY_GROWTH_DAILY_CAP` and `KS_TOPIC_GROWTH_MAX_PER_SYSTEM`. It logs counts only
(`content.topic_growth`). The operator's `content propose-topic --page <candidate address> [--dry-run]` (under the pass's own lock), `content topic-candidates [--status]` and the owner's `content topic approve --topic <id>` / `content topic reject --topic <id>` (`src/topic-operator.ts`) are its commands: a topic that grew is not servable until it is approved.

Two consumers belong to Quick answers (v3 S-9b, D-253 to D-255). `supply.answer-quick-answer` writes one answer through the personal reasoning harness (role `supply.quick-answer`), has a second model check each sentence of it (role `supply.quick-answer-support`, S-7b's checker, D-250), makes at most one rewrite and one more check, and settles the row, with at most six paid attempts and a 1,950 s claim; it is on the same switch as the personal harness and its caps are `KS_SUPPLY_QUICK_ANSWER_DAILY_CAP` (default 20 in `local`, 0 elsewhere; 0 is off) and `KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP` (default 10), the same values as the API. `supply.purge-quick-answers` is a cron every ten minutes that closes the answers still waiting after the wait limit (clearing their words), deletes the ones whose day is over, and logs `supply.quick_answers_given_up` and `supply.quick_answers_purged`.

Three consumers belong to What if and Another perspective (#244, D-049, D-211). `scenarios.write-answer` writes the short answer card of
one what-if (IDs only in the payload; the run is the branch ID; the asker's own scope pays; no model is asked with fewer than two
claims to cite) and stores it only after the card's own checks. `scenarios.suggest-draft` asks the Scenario Planner
for the directions of one draft with the personal reasoning harness (IDs only in the payload; the run is the draft ID, so
a redelivery never pays twice) and commissions nothing. `scenarios.resolve-branches` runs every minute: it binds a
preparing branch to its admitted Scroll, sends the next take of a rejected one (up to three), closes a branch that cannot
be produced or is 30 minutes old, ends the wait for a short answer that took twelve minutes, and hints the thread's members; it
logs `scenarios.branches_resolved`. The worker
builds the thread guest, the made-to-order readers and the production sender for them (`threadGuestProviders`,
`madeToOrderProviders`, `scrollProductionSenderProviders`).

`node dist/operator.js supply recover-open-demand [--dry-run]` (`src/supply-operator.ts`) sends one
resolver job for every ask that is still open from before Create existed and prints the counts. It is
idempotent and calls no provider.

`node dist/operator.js supply expire-stale-planned-demand [--dry-run] [--limit <1-1000>]` (`src/supply-operator.ts`, D-410) sends
one resolver job for each of the Planner's demands still `deferred` well past the wait limit (oldest first, at most `--limit`,
default 100) and prints how many it found, queued, already queued and whether more remain. The resolver closes them. It calls no
provider.

`node dist/operator.js scenes backfill-looks [--dry-run] [--limit <1-1000>]` (`src/scenes-operator.ts`, D-102) gives worlds
that were projected before looks existed their look. It sends one `scenes.backfill-looks` job for each universe that has
a projected system, planet or region without one (at most `--limit`, default 100, and it says when more are left), and the
`scenes.backfill-looks` consumer inserts the missing rows under that universe's lock. No slot, seed, family or anchor
moves, no provider is called, and running it again assigns nothing. It needs only `KS_WORLD` and `DATABASE_URL`.

`node dist/operator.js geography backfill-groups [--dry-run] [--limit <1-1000>]` (`src/geography-operator.ts`, #871, D-446) groups
the stars that formed before grouping existed, at once, instead of at each person's next Cartographer run. It sends one
`geography.backfill-groups` job for each universe that has a star no group holds (at most `--limit`, default 100, oldest first;
it prints one JSON line `{command, dryRun, found, queued, more}`), and the `geography.backfill-groups` consumer groups them under
that universe's lock by the same code a run uses: no model, no run, and each new group takes its first star's name until it
gains a star. Nothing already grouped moves, no provider is called, and running it again groups nothing. It needs only `KS_WORLD`
and `DATABASE_URL`; exit 0 done, 2 bad usage, 1 failure.

`node dist/operator.js composer replay-policy --since <ISO date> [--limit <1-20000>] [--intent-weight <0-1>]
[--recent-topic-penalty <0-1>] [--sweep]` (`src/composer-operator.ts`, D-190) re-runs the retained vertical Composer decisions
recorded since a date under `composer-policy.v0`, v1 and v2 and prints counts and shares only: first offers that stay on the
source's topic, are another part of its series or move to another Jev subject, how often sticky format fell back, and (D-408)
how many first offers the person had already met, how many repeat another to the same person, and which tier (unseen or last
resort) and place relative to the source (analytics) each falls under. It
names no person, session, asset, title or text, calls no model and writes nothing. It needs only `KS_WORLD` and
`DATABASE_URL`; exit 2 on bad usage. See the Composer README, "Policy replay".

`node dist/operator.js geography reconcile-coverage [--universe <uuid>] [--unit <explanationUnitId>]... [--dry-run]` (`src/geography-operator.ts`, #674, D-416) is the one-time
pass that marks every topic with a support key dirty for readers who read before dirty tracking existed, so the Cartographer reads each once,
newest first, in paced batches. It reads no support, calls no model, starts no run and marks nothing twice; it prints counts only (exit 0 done, 2 usage, 1 failure).

`node dist/operator.js geography correct-names [--universe <uuid>] [--dry-run]` (`src/geography-operator.ts`, #929, D-478) is the one-off
that puts right the place names stored before a place was only ever called by its catalogue name. It makes every factual place whose label is
not its stored name due now (that place's own `quiet_check_at`, nothing else); the quiet sweep (every 15 minutes) hands them to the settle, which
revises each label to the catalogue name by the rules, with no model, no run and under each person's own lock. It prints one JSON line of counts
(`universes`, `places`, `marked`); `--dry-run` writes nothing. Run it again to see that nothing is left. Exit 0 done, 2 usage, 1 failure.

`node dist/operator.js geography dry-run --universe <uuid>` and `planner dry-run --universe <uuid>` (`src/dry-run-operator.ts`,
`src/dry-run-wiring.ts`, #674, D-411) say what one Cartographer or Planner run would do for one universe now, without doing it:
READ ONLY, always rolled back, no model, no job. Their ports are built from this worker's own providers (`jobWiring`, through a
small resolver that builds only what they reach) with three differences, each on purpose: the personal scope is the read-only one
(`makeWithDryRunPersonalScope`), enqueueing is refused, and the content authority recheck is the lock-free one. Each prints one JSON
line of counts and codes only (never a label, title, topic, unit, reference, universe or account), so it is safe to paste into a
public issue. They need `KS_WORLD` and `DATABASE_URL`, and `KS_CARTOGRAPHER_ENABLED` / `KS_PLANNER_ENABLED` to report whether a real
run would be switched off. Exit 0 read, 2 refused (usage, unknown or suspended universe), 1 failure. See the Operator README, "Dry
runs", and the runbook `docs/v2/operations/looking-at-the-system.md`. Status: implemented; covered by `src/dry-run-wiring.test.ts` and
`tests/integration/release/dry-run-operator.test.ts`.

The `operator.watchdog` consumer (D-411) runs every hour (cron `7 * * * *`): the code-only health rules over `ops.watchdog` (dead-lettered
jobs per queue, the same failure code repeating, a Planner or Geography run held `queued` or `prepared`, a universe whose Cartographer
keeps settling the same unhealthy `insufficient` outcome while it has coverage references, a `composer-policy.v2` vertical decision whose first offer was met
while an eligible candidate was not, and old `unknown` model attempts). Each rule that fires logs `watchdog.alert` (warn) with `reasonCode`,
`count`, `windowSeconds` and a queue, module or outcome code where it applies; a rule whose read fails logs `watchdog.rule_skipped`. It
reads only, repairs nothing, names no person and calls no model. The thresholds are one object (`WATCHDOG_THRESHOLDS`, Operator
module). Status: implemented; covered by `tests/integration/modules/watchdog.test.ts`; not yet runtime-verified on dev.

`node dist/operator.js rooms write-cast --room <uuid> --roles explainer,skeptic[,storyteller|connector]` (`src/rooms-operator.ts`) writes an engine room's residents from four fixed faces through the same check a written cast goes through (it refuses a private room and a room whose residents have spoken; Rooms v6, #964). It writes room rows only: no member, no message,
no provider call. The operator looks after engine rooms with `rooms hide-message`, `rooms remove-person` and `rooms close` (D-498); there is no command that makes a room (the matchmaker does, D-498) or names a moderator (there are none, D-501). The `rooms.contribute` consumer answers a member's ask of an AI inhabitant with the personal
harness (it ends the ask as failed while `KS_REASONING_PROVIDER=none`). The `rooms.cast-due` and `rooms.cast-pass` consumers
(v3 R-2, D-162) are registered only while `KS_REASONING_ROOM_ENABLED=1`: the first decides, with no model call, whether a resident
answers a message; the second makes the model call of an allowed turn under the nonpersonal `rooms` reasoning scope. So does
`rooms.summarise` (v3 R-3, D-169): one call per room and 12-hour window that writes "while you were away", under the same scope as an
`ambient` role, with kept-out members and removed messages left out of what it reads.

The `rooms.purge-room` consumer (Rooms v6, #963 5b) deletes the rows of a private room that was deleted, a few hundred at a time and children before parents, as a system actor with no personal scope and no model: the job holds the room's ID alone, and it does nothing for a room that is not deleted. `rooms.sweep-deleted-rooms` (cron `*/10 * * * *`) hands up to 100 deleted rooms that still have a row to it, the longest-deleted first and going on from where its last run stopped (so a room that cannot be purged does not keep later ones from being reached), for a room an account deletion deleted without a job. Both are registered whatever the rooms switches say; they log `rooms.room_purged` and `rooms.deleted_rooms_swept` with a count and nothing else.

The matchmaker (Rooms v6, #965) has three consumers, all registered whatever the rooms switches say because none calls a model. `matchmaker.sweep-inputs` (cron `*/30 * * * *`) hands the opted-in universes whose inputs are due to `matchmaker.refresh-inputs` (the next look moves 30 minutes on as a lease; a universe that is cleared, suspended or not recording waits a day). `matchmaker.refresh-inputs` enters the person's scope as the system actor `matchmaker.refresh`, refuses while recording is paused or its generation moved, and otherwise copies the library topics of their planets and stars from their own map into `matchmaker.inputs`. `matchmaker.match` (cron `30 21 * * *`, 03:00 in India) reads one pool (at most 5,000 people, those considered longest ago first, then marks them considered, so a larger pool is read over several nights), groups it, checks each person in a proposed group in their own scope (`matchmaker.match`), and queues one `matchmaker.write-room` for each of the first `KS_MATCHMAKER_ROOMS_PER_NIGHT` groups (a job ID for each place of the night, so a second pass adds none; none are queued where the world has no room writer). They log `matchmaker.inputs_swept`, `matchmaker.inputs_refreshed`, `matchmaker.match_ran` and `matchmaker.rooms_queued`. Settings: `KS_MATCHMAKER_MIN_GROUP`, `KS_MATCHMAKER_MAX_GROUP`, `KS_MATCHMAKER_MAX_ENGINE_ROOMS`, `KS_MATCHMAKER_OPEN_AT`, `KS_MATCHMAKER_INVITE_DAYS`, `KS_MATCHMAKER_ROOMS_PER_NIGHT`, `KS_ROOMS_RESTING_DELETE_DAYS`.

The room itself is made by two more consumers (Rooms v6, #965). `matchmaker.write-room` is registered only where `KS_REASONING_ROOM_ENABLED=1`, because it makes one model call under the nonpersonal `rooms` scope (the role `rooms.room-writer`, the `ambient` budget class, the harness's one repair): each person of the group is visited in their own scope as the system actor `matchmaker.write-room` and qualified again, the model is told only the topic's catalogue title and description, code checks every word (`checkRoomDraft`, `checkCast`, the kit's contrast rule), the room is stored `forming` through Rooms' lifecycle, and each person is asked in under their own scope (an invitation lasting `KS_MATCHMAKER_INVITE_DAYS` and a `match_invite` notice unless they turned it off). It logs `matchmaker.room_written` with a word. `matchmaker.settle` (cron `*/15 * * * *`, and queued ten seconds after a yes) opens a room two people said yes to at the same moment, deletes the forming rooms whose invitations lapsed with too few yeses (and their invitations: nothing is left), rests the open rooms nobody has written in for 21 days, deletes the rooms that rested `KS_ROOMS_RESTING_DELETE_DAYS`, and invites one newly matched person into an open room below `KS_MATCHMAKER_MIN_GROUP`. It logs `matchmaker.rooms_settled` with a word and a count for each step. `matchmaker.force-room` (registered with the writer) is what the operator's `matchmaker force --accounts a,b,c,d` queues: the same match narrowed to those accounts, skipping only the closeness ranking and the night's limit; the operator command refuses live. It logs `matchmaker.room_forced` with the outcome and how many accounts it named, never which; the command logs `rooms.operator_action` with the same count. A redelivered `matchmaker.write-room` looks its room up by ID first, so a stored room is neither written nor paid for twice and whoever has no invitation is asked now; a person whose root is busy does not stop the others, and is asked at the next delivery or by the top-up. `matchmaker.refresh-inputs` also notes the topics of the engine rooms the person left or was removed from, for good, in `matchmaker.avoided_topics`.

Operator commands of feature control (D-522; `src/access-operator.ts`), in every world: `access grant-admin --email <address>` or `--account <uuid>` puts an active account into `admin`; `access report` prints who has each feature, since when, and the mark of its switch. Neither prints or logs a person.

Operator commands (Rooms v6, #965; `src/matchmaker-operator.ts`, `src/rooms-operator.ts`): `matchmaker run-now` queues tonight's match now (every world); `matchmaker force --accounts <uuid,uuid,uuid,uuid>` queues one forced room (dev, stage, ci and local only); `rooms hide-message --room <uuid> --message <uuid>`, `rooms remove-person --room <uuid> --account <uuid>` and `rooms close --room <uuid>` are an engine room's three operator controls, for engine rooms only, run in every world (a report on a live room must be able to be acted on), answer a word (`hidden`, `removed`, `closed`, `unknown_room`, `nothing_to_do`) and are each recorded as the event `rooms.operator_action` with the room, the command and who ran it (`cli:<name>`).

The `rooms.scene-due` and `rooms.scene-pass` consumers (Rooms v6, #964) are registered with the cast jobs where `KS_REASONING_ROOM_ENABLED=1`: the first decides, with no model call, whether a scene or a welcome begins in a room where a person has a lease (queued by that person's presence beat, once for each room and two-minute slot); the second makes the planning call (the roles `rooms.ambient-scene` and, for a welcome, `rooms.ambient-greeting`, and the shared support check, under the nonpersonal `rooms` scope) and says the lines one at a time, 20 seconds apart, each rechecking who is here and who is typing (D-496). The `rooms.feed-heartbeat` consumer (cron `*/10 * * * *`, v3 R-8, D-248) gives each open room that has someone listening and a person present right now one look by its residents: it writes the room's memory again when due and posts a find about a library asset the room has not seen (the roles `rooms.ambient-memory` and `rooms.ambient-find-<role>`, one for each of the four roles, under the nonpersonal `rooms` scope; a look settles at most one find in each one-hour slot and rechecks who is here right before it posts; no call when there is nothing to do). It is registered only where `KS_REASONING_ROOM_ENABLED=1` **and** `KS_ROOMS_FEED_ENABLED=1`, so a world that has residents on does not start posting until its own switch is on. `rooms feed --room <slug> [--dry-run]` (`src/rooms-feed-operator.ts`) makes one look at one room exactly as the heartbeat does, or prints the assets code would choose from; one JSON line.

`node dist/operator.js content produce-library [--only <keys>] [--interactive-first] [--dry-run]` sends
the production jobs of recipes that need one (a rejected recipe gets its next take, at most three) and
`content catalogue sync [--dry-run]` and `content catalogue status` (`src/catalogue-operator.ts`, D-419) import the library plan as the next release of the topic catalogue (and make servable the topics whose supply has been released) and print the release and its counts; shared tables only, no provider. `content catalogue set-question --node <id> --question "<text>" [--dry-run]` (#976, D-490) sets or changes the question of one system or topic by an operator release (the sentence a galaxy's black hole shows; it refuses a facet, a retired node, an id the catalogue does not hold and text that is not one short question ending in "?", and prints codes and release numbers, never the text). `content topic-candidates` shows a grown topic's question beside its label and meaning, so it is read before `content topic approve`. `content propose-recipes --topic <planet id> [--facet <facet id>] [--dry-run]` and `content recipes [--status]` (`src/recipes-operator.ts`, D-412) propose recipes for a planet that exists (one model request and at most one repair, no job sent) and list the stored ones with no body text (and why one is stopped: `stoppedBy`); `content recipe retire --key <key> --reason "<why>"` (D-482) retires one stored recipe by hand, so no take of it starts and a job already queued for it ends without a model request, as it does for every recipe of a topic that was turned down. `content production-status [--only <keys>]` lists every recipe's standing, and for a v2 recipe its regeneration state, the takes it has
left and what the answer check said. `content regenerate --only <keys> [--dry-run]` (`src/library-operator.ts`, D-197) sends the next take of a
v2 recipe whose Scroll is served; the new take is stored held. These touch only the shared database and pg-boss; no provider is called. (`content ask-check`, which ran the "You asked" support check again over stored ask answers, is deleted with the v1 writer, #818, D-443.) `content admit-continuity [--dry-run]` admits the library
plan's series (Part tabs) and related moves (Related tab) between the published Scrolls: idempotent,
shared database only (D-059).

`node dist/operator.js content review-list [--all]`, `review-show --asset <id> [--revision <n>] [--sources]`, `release --asset <id> --revision <n>`
and `reject --asset <id> --revision <n> --reason <text>` (`src/review-operator.ts`, D-138) are the review gate for v2 library Scrolls:
what is held, the text to read (with what the answer check said, D-198), and the two decisions, each recorded with who and when. They use the shared database only, refuse worlds
outside dev/stage/ci/local, and call no provider. `review-show` prints the Scroll to the terminal and never to the log. `review-list` and `review-show` carry what the library support check said only with `--show-check` (D-415): it is hidden while the check is measured against the operator's own decisions.

`node dist/operator.js content policy approve-topic --topic <id>`, `revoke-topic --topic <id>`, `withdraw --asset <id> --revision <n>` and `status` (`src/policy-operator.ts`, #674, D-418) run the release policy by hand, over the shared database only (no provider; worlds outside dev/stage/ci/local are refused). `approve-topic` approves a catalogue topic for automatic release of its later Scrolls and refuses a sensitive topic (medicine, health, law, finance, political or religious history, current events, safety) or an id the catalogue does not hold as a topic; it releases nothing by itself. `revoke-topic` takes the approval back (a Scroll already released stays served). `withdraw` takes a Scroll the policy released down with the existing withdrawal and revokes its topic's approval in one transaction; it leaves a Scroll an operator released alone. `status` prints counts only: the switch and cap as this shell's environment says them, the approved and revoked topics, the releases of the policy (today, in all, withdrawn), and for the revisions waiting for a decision how many the policy would release now and how many each code holds. Every change is recorded with who and when and writes a `content.release_policy_changed` line.

`node dist/operator.js content support-check-replay [--since <ISO date>] [--limit <1-500>] --max-requests <0-1000> [--fail-on-partial]` (`src/support-check-operator.ts`, D-415) measures that check against the operator's own release and reject decisions (a person's only): it runs the check over decided revisions that have no result, through the production harness (`KS_REASONING_PRODUCTION_ENABLED=1`, `KS_MINIMAX_MODEL=MiniMax-M3.1-Flash`), within the request cap, and prints one line of counts for each revision and the agreement over the decisions made before a result existed (the confusion matrix, the rejected revisions the check would have passed, the released ones it would have flagged, rates with their Wilson intervals, by recipe family, the older half choosing and the newer half reporting, and a plain statement of whether the number of rejected revisions can conclude anything). Its last line says `done`, `partial` (decided revisions skipped for the cap) or `stopped`. It writes only the check's own result rows, is idempotent per revision and checker version, and prints no sentence. Exit 0 done or partial (2 with `--fail-on-partial`), 2 refused or stopped, 1 failure.

The content production operator is `node dist/operator.js content produce-scroll --topic <recipe>
[--take <1-6>] [--dry-run] [--resume]`, a debugging tool over the same use case. It refuses worlds outside dev/stage/ci/local, defaults to
`MiniMax-M3.1-Flash`, prints the request maximum (two for a v1 recipe: one writer call and at most one repair; six for a library recipe that is a document v3, which the bound of D-198 kept), uses the
explicit nonpersonal harness grant, and emits bounded IDs, outcome codes and reported usage only.
`--resume` reuses the frozen job and attempt IDs; unknown attempts never resend. When a Scroll is
refused, `node dist/operator.js reasoning rejected [--attempt <uuid>]` shows the kept, redacted answer
and the validator's findings. No production job or source text is placed on the HTTP path.

`node dist/operator.js content writer-spike-v3 --topics <recipe keys> --arms <a,b> [--raw-dir <absolute dir>] [--out <file>] [--concurrency <1-4>] [--spike-id <id>]`
(`src/writer-spike-v3-operator.ts`, #771) runs the document v3 writer on the ten recipes of the spike's own plan table, in arm `a` (one
reply: at most three requests, the writer and its two repairs, D-445) and arm `b` (the prose, then its staging: at most six), through the same harness grant
(`MiniMax-M3.1-Flash` only), and prints one JSON line per recipe and arm. `--raw-dir` keeps every paid reply, one file each, and
`--out` the accepted documents. `node dist/operator.js content writer-spike-v3-blind --in <out file> --page <html file> --key <key file> [--seed <n>]`
(`src/writer-spike-v3-blind.ts`) turns those documents into one local page to read without knowing the arm, and a key file to open
afterwards; it touches no database and no provider. Both admit and publish nothing and need no migration. The raw folder, the
page and the key hold the model's text: keep them outside the repository. How to read the output: the runbook, "The v3 writer spike (#771)".

The explicit `planner.run` consumer (#236) calls the personal Planner with the delivery abort
signal. `KS_PLANNER_ENABLED` defaults to 1 in world `local` and 0 elsewhere (dev sets 1); with 0,
deliveries persist `blocked_disabled` with no reservation. The role spends the shared MiniMax plan
within the harness caps. Backend
`RequestPlanner(authority,{commandId,resumeRunId})` requeues the same blocked business ID after
review; unknown attempts remain ledger-bound and never resend. There is no direct paid Planner
operator command or consumer UI in this slice. Protected `planner.*` rows expose revisions/status
for operator inspection; ordinary logs contain no Planner context or proposal text.

The `composer.prepare-buffer` consumer (#234) prepares the next vertical Explore move for an offer the
person just activated and stores it for the next navigation (`modules/composer/README.md`). It reads the
session, candidates, Hide and the person's stored Jev assessments in one short transaction, may ask Jev
(`KS_JEV_ENABLED=1`) outside any transaction, only about shortlisted candidates that have no stored
assessment from the last 30 minutes (D-058), then adds what it paid for to the stored assessments, persists
the ranking and replaces the person's buffer in a second one. It ranks under the policy the world sets
(`KS_COMPOSER_POLICY`, `v0` unless set, D-190, D-408). A job for a
superseded intent, an unactivated offer or an old epoch is skipped. A redelivery does nothing. It logs
`composer.buffer_prepared` with the outcome code and counts only.

`node dist/operator.js composer prune-backfill [--max-universes <1-5000>]` (`src/composer-operator.ts`, #674) is the one-off pass with
no lookback behind that job: it reclaims the old, unheld, expired Composer decisions of universes that are never active again, in
pages and bounded batches under each universe's own personal scope, never touching a decision an offer or a live buffer holds. It
stops after `--max-universes` (default 1000), prints counts and `complete`, and can be run again. See the Composer README.

`node dist/operator.js evidence rebuild-interest-rollups [--max-universes <1-5000>]` (`src/evidence-operator.ts`, #674, D-420) builds every
person's system and person interest roll-ups from their topic rows, stamps what each topic row was counted as and lets the table's trigger fill
the `log_weight` of rows no writer touched since migration 0121. It is idempotent (a person already rebuilt gets the same rows), takes one
transaction per person under their own personal scope, stops after `--max-universes` (default 1000), prints counts and `complete`, and can be run
again. Run it after the deploy that applies 0121 and before `KS_COMPOSER_POLICY=v3` is set, and after any rollback to a binary that does not write
roll-ups. See the Evidence README and docs/v2/operations/environments.md.

The registry also holds `composer.prune-decisions` (cron `7,37 * * * *`, #674): it finds the universes with a decision that expired
within the last seven days and that no offer or live buffer holds, and for each of at most 25 prunes a batch of 500 in its own
short transaction under the personal root as a system actor. It is rules and SQL only: no model, no network wait, no provider. A
universe the root refuses is skipped; a busy one is left for the next pass. Logs `composer.decisions_pruned` (rows deleted, outcome
`partial` when a universe was left). Decisions an offer holds are not reclaimed (offers have no retention yet). Status: implemented,
covered by `tests/integration/modules/composer-prune.test.ts`; not yet runtime-verified on dev.

It also holds `experience.prune-cover-outcomes` (cron `22,52 * * * *`, #748): it finds the universes with a cover outcome past its
30-day life and, for each of at most 25, deletes a batch of 500 in its own short transaction under the personal root as a system
actor. Rules and SQL only. A universe the root refuses is skipped; a busy one is left for the next pass. Logs
`experience.cover_outcomes_pruned` (rows deleted, outcome `partial` when a universe was left). Status: implemented, covered by
`tests/integration/modules/cover-outcomes.test.ts`; not runtime-verified.

U05 (#363) normally registers the fixed `scenes.expire-formation` consumer and five-minute UTC
`scenes.recover-formation` scheduled consumer. They finalize only the exact current due claim as
skipped, never create formation, grant animation, consume content or invoke a model/provider.
Expiry has 120s/three 10s-backoff retries; recovery 180s/three 15s-backoff retries; both concurrency 1,
7d queued/2d settled plus declared dead letters. Recovery re-enters owner/epoch/root/Clear fences
with 250ms locks/2s statements and at most 30s between-op work per delivery. Generated bigint ordinal
pages read 101/process 100 against a captured ceiling; one required fixed advancing child commits
before any owner root acquisition. Live duplicate child cursors dedupe, final pages do not wake
again, and overlapping scheduled passes may revisit due rows. Exhausted final delivery/root lock
or crash leaves durable due state for the next finite pass. The ordinal-only global cursor has
no personal UUID or per-account effect authority; full/Clear erases the personal row and all exact
private expiry job states. Old late work cannot restore removed IDs or touch fresh-epoch data.

## Canary (post-deploy, #674, D-413)

`node dist/operator.js canary run [--personas <ids>] [--base-url <url>] [--speed <1-60|max>] [--many <1-60>] [--wait <seconds>]
[--timeout <minutes>] [--keep] [--strict] [--allow-stage]` and `canary cleanup [--run <id>] [--dry-run]` (`src/canary-operator.ts`;
the journeys, rules and reads are the Operator module's, see its README) drive the deployed API and worker with disposable test
accounts, the way a client does, and report whether the algorithms behave. It makes one account per persona with the operator
sign-in use case (`canary-<run>-<persona>@<operator pattern>`; minting writes the accounts and their audit rows), redeems each
link through the real HTTP route, and from then on uses only public routes. What those routes cause is what a reader causes:
the worker projects the evidence, and the Planner, Cartographer and Jev make their model calls within the world's caps. A
disposable account never starts or joins shared supply (Supply's one check on the account's disposable flag), so the run
commissions no production; the summary reports the model attempts by role and the commissioned work, which must be 0.
Unless `--keep`, each account is deleted through the real deletion flow and the receipt must say `completed`.

Configuration: the operator-sign-in variables of the API's `issue-sign-in` (`KS_WORLD`, `DATABASE_URL`, `KS_PUBLIC_ORIGIN`,
`KS_ALLOW_OPERATOR_SIGN_IN=1`, `KS_OPERATOR_SIGN_IN_PATTERN` with one `*` in its local part). Refused (exit 2) in any world but
`dev`, `stage`, `ci` and `local`, on `stage` without `--allow-stage`, and for a `--base-url` that is neither the world's origin
nor this machine. Reading is paced on the wall clock: the server bounds a claimed interval by the time since activation, so
`--speed` only makes the readers quicker, never the canary. `--wait` (default 600 s) bounds the wait after the journeys for
projection, formation and Planner runs; `--timeout` (default 90 minutes) bounds the whole run.

The run id goes to stderr at the start. SIGINT, SIGTERM, SIGHUP and the timeout stop the journeys, skip the judging and delete the
run's accounts within a bounded wait (a second signal exits at once); the result is `aborted`. `canary cleanup` finds this world's
`canary-<run>-<persona>` accounts again (optionally one run) and deletes them through the same flow; it opens no other address, and
`--dry-run` only counts. A long run belongs under `tmux` or `nohup` so a closed terminal does not stop it.

One JSON line on stdout with counts and codes only (never an id, title, address or link), even after a crash (`result: "failed"`
with a `reasonCode`); diagnostics on stderr. Each invariant reports `ok`, `violated`, `not_exercised` (what it guards never happened)
or `inconclusive` (its evidence was still being projected); `--strict` also fails a run with any `not_exercised` or `inconclusive`.
Exit 0 passed or done, 1 an invariant was violated, the run was aborted or it failed, 2 refused or bad usage. Runbook:
`docs/v2/operations/environments.md`, "Run the canary on dev". Status: implemented; covered by
`tests/integration/release/canary-operator.test.ts`.

## Personal recording composition

Related: #381.

The worker binds Identity's actual own-account adapter and `FENCE_PERSONAL_RECORDING`. The
own-account adapter supplies the branded current lifecycle reader through the same actual gate;
root-only or pair-only authority cannot stand in for it. Each personal recording use case owns
its existing fresh root → one account UPDATE → original-generation protocol. The composition root neither acquires
a second gate nor creates a recording capability.

Planner and Geography inject the required `RECORDING_REASONING_HARNESS` built by
`personalRecordingReasoningProviders`, with BOTH actual module-owned run checkers. Its role
header/purpose/account/original-generation/claim/full-context/model-context proof is required
before private execution and apply. The nonpersonal production and room
harnesses remain separate; neither substitutes for a missing recording-role owner. Missing tokens
or required owner effects fail construction rather than return a successful empty result.

Evidence receives the actual Experience lineage/channel readers, lifecycle reader and PC's
four-method activity effect. The required material callback passes the SAME genuine original-
generation capability and source revision to actual Planner and Geography in the caller's
transaction. Source intake, qualification and derived work retain their own finite bounds and
original delivery identities. The explicit consumer registry, same-business attempt ledger,
strict normal/retirement UUIDs and claim-fenced recovery remain owning; no additional queue,
provider allowance, poller or automatic paid retry is introduced.

These bindings preserve all feature/provider/production flags and paid permits, including their
default-disabled behavior. The existing installed release boot fixture constructs the real Nest
worker registry and checks start plus bounded SIGTERM drain; it is meaningful DI/process evidence
only when run by hosted Actions on the final composed candidate. Full positive recording,
paused/stale/cross-generation, retained-accounting and populated Clear behavior still require the
actual complete API/client/worker graph and separate hosted/real-service acceptance. Local
static checks and source review alone establish neither activation nor deployment.
