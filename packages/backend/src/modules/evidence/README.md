# modules/evidence

Evidence turns actual reading and playback reports into bounded encounter evidence. The device
sends a batch; intake checks its exposure, account, epoch and original recording generation,
stores accepted observations and queues projection in the same transaction. The reply means
stored, not qualified. Projection later updates activity and Personal Context.

```mermaid
flowchart LR
    Device[Recorder batch] --> Intake[Check lineage and recording authority]
    Intake --> Stored[(Observations and required job)]
    Stored --> Projection[Qualify actual encounter]
    Projection --> Context[Personal Context]
    Context --> Readers[Composer, Planner and Geography]
```

Start with [public.ts](public.ts), [intake](application/ingest-observations.ts), then
[reading projection](application/project-scroll-reading.ts). The API and worker bind dependencies;
this module does not trust a queue payload or a client claim as current authority. For example,
`not_recorded` with `recording_generation_stale` closes that original batch; retry must never
relabel its observations with a newer generation.

Run `pnpm --filter @knowscroll/backend exec vitest run src/modules/evidence` from the root.
The [integration suite](../../../../../tests/integration/README.md) checks database projection,
recording fences and erasure. The rules below describe source behavior; current deployment
evidence belongs in [Status](../../../../../docs/STATUS.md).

Owns: `evidence.action_events` (`0005`, the explicit-action channel: a Save is not a consumption
encounter), `evidence.observations` and `evidence.encounter_evidence` (`0012_evidence_observations`).

## Recording-aware evidence

Status: implemented in source and CI; not exercised on a running system. Related: #381, schema 0042.

The API mounts both the legacy batch route and the strict recording-aware route; API and worker
composition supply the required recording effects. Runtime acceptance of a complete recording
journey still requires separate evidence. In particular, legacy records without a certified
original generation must not gain current recording authority.

All intake and growth consumers enter the personal root, acquire the current own-account UPDATE
barrier, then obtain Identity's genuine `RecordingScopeTx` for the ORIGINAL generation. Work that
waited behind a toggle or Clear cannot apply afterward. Omitted-generation legacy wires/jobs are
permitted only in actual initial 1/on; v2 requires its submitted original generation. Queue schemas
remain Zod objects exposing `.shape.universeId` for erasure inventory, refuse reserved generation
fields on v1 (including explicit undefined), and never strip malformed v2 into a legacy branch.

The separate strict `observation-batch.v2` requires a session whose ID is the actual accepted
activation command ID. Experience owns the current descriptor and activation decision; Evidence
registers the session in that same transaction, sampling its own server clock before ACK. A restart
has a fresh activation command/session and may start later than the first eligible activation.
Registration alone earns no qualification, activity, material revision or job. The SQL origin and
deferred completed-receipt guards bind generation, exposure and activation. No client clock is
server authority. Session-relative visibility intersects only that session's active dwell. Within
the current generation, independently observed seen sets combine and session dwell is capped by
one eligible server elapsed span. Legacy and session raw interval clocks never union together;
recording qualification policies have distinct version strings.

The event key remains global `(universe,eventId)`. Newly accepted bounded payloads have a reserved
strict internal envelope with clock domain and a server-computed SHA-256 of the original event,
instrumentation and generation. Exact unchanged retries count duplicate before the lifetime-cap
check and change nothing. Reusing an ID with different wire content refuses `lineage_mismatch`.
A historical pre-envelope row cannot prove its original body after timestamp/interval clamping:
reuse of that ID also refuses `lineage_mismatch`, even for a plausible old retry. There is no
reconstruction, backfill or guessed hash. The future client owner must discard that old scoped
batch and require a deliberate fresh session, never automatically relabel or re-ID its intervals.
Fresh v1-shaped IDs remain accepted only at actual initial 1/on. Necessary encounter history is
unchanged. A 1001-row lifetime probe precedes generation filtering; oversized inconsistent history
returns a typed `observation_limit`, and the 1000-event lifetime budget never resets on toggles.

`recording_segment_heads` keeps exact current-generation qualification/activity identities.
Audit revisions allocate from an indexed global exposure/revision reverse seek; a new generation
never reuses an audit revision. Activity requires an existing genuine Experience descriptor and
never calls `ensureLineage` to manufacture eligibility. Old already-activated exposures without
one confer no new activity until actual eligible activation. New segment factual proofs exclude
pre-descriptor observations and pre-envelope legacy bodies. The server alone records
`descriptorEligible` plus the immutable descriptor attribution SHA in a strict internal event
envelope, after a genuine same-root/generation read proves the exact exposure/asset/revision and
actual eligible activation. Client metadata cannot grant this marker. Markerless/false envelopes
never upgrade, including on exact retry. The projector requires that marker and exact descriptor
SHA; millisecond timestamps are only a defense, never lineage proof. Only this eligible projection
writes `source_vector.legacyQualificationId`; current legacy qualification reads resolve that
exact universe/epoch/exposure/generation/audit pointer. Session qualification remains a separate
head. An old audit cannot seed a new descriptor even when its PostgreSQL timestamp sorts after the
later JavaScript initialization within the same millisecond. Committed legacy state remains retained independently.

`recording-credit.v1` is one fixed exposure reducer/cache, with bounded independent legacy/session
source slots, never a generation-history array. Advancing generation freezes the previous EFFECTIVE
value, not an old source head. q uses maximum, qualification/measurement and H/R retain factual
presence, and explicit current eligible false L/B overrides prevent resurrection. NULL channel
state is uncertified and does not borrow necessary Save/Like truth. The immutable attribution
fingerprint cannot change between generations. On first conversion, <=16 old committed topic rows
are checked for exact weighted scalar/channel/Q/O consistency. Old storage lacks the full
explanation/facet/attribution fingerprint, so this source still refuses uncertified conversion
with `RECORDING_LEGACY_ATTRIBUTION_UNCERTIFIED`; it preserves old downstream credit rather than
moving it to today's catalogue. No automatic legacy certification is installed.

The `activity_revisions` audit stores ONLY current-generation segment channels scored by the
unchanged `activity.v0` weights/cap. It contains no inherited effective channels. Its versioned
input vector binds the exact current factual source IDs. The recording-credit cache and weighted
topic replacements separately hold one-exposure EFFECTIVE channels/Q/O. Existing legacy
`activity_current` heads are not rewritten; a missing parent is inserted once only to satisfy the
unchanged topic-contribution FK. Modern current identity uses the generation-specific head.

`RecordingActivityDerivedInput` separates `currentSegment` exact activity/qualification references
and observed coverage from `evidenceEffective`. There is no recording top-level `qualified` alias.
PC must use its OWN committed baseline and only current-segment factual proof; Evidence's inherited
qualification is never new PC support. The composite `recording-coverage.v1` witness key includes
source kind (legacy/segment), exposure, generation, activity, qualification and certificate digest.
Retained exact audit checks never fall back to latest exposure identity; an existing committed
legacy-g1 PC witness remains distinct from a new g1 segment. Content still owns current mapping,
meaning and publication authority after any waits. Certificates remain factual static coverage,
not learning or understanding. A Reel's certificate binds only the facets whose required segments were watched
(see Observed static coverage).
Segment certificates additionally bind the exact SAME-generation Evidence activity head and the
known-policy legacy/session Q source pointer. Moving that current pointer refuses the previous
certificate immediately, before the PC projector runs. A newer unrelated exposure-wide audit is
not authority and does not invalidate a selected source. Older sealed-generation heads continue
to validate their original complete identity; independent legacy-base witnesses do not borrow a
segment head. This is a read fence, not a new correction API or permission to rewrite old history.

The required Experience effects factory implements all four methods with genuine recording
transactions. It validates <=2 channel effects against owning action/command and exact persisted
segment decisions, not caller-only pointer revisions. Derived Evidence/PC changes allocate exactly
one root revision and one REQUIRED material-change carrying the same original generation; the
consumer sends no notice. Experience reuses that revision and emits its one notice. Standalone
activity projection owns its own one revision/notice. A required owner/job failure rolls the whole
transaction back. Missing PC's four-method effect or material-change port is an error, never a
successful empty fallback. Read/replay paths do not repair missing legacy state. Reconciliation
visits <=100 stable IDs and current-generation descriptors only, with explicit original generation;
old/absent/ineligible sources are not reconstructed.

The erasure inventory now includes recording credit, segment heads and sessions before their
referenced audits. PC must erase its dependent source/certificate rows first, then Evidence, then
Experience descriptors/origins/receipts. All three ordinary/retained/dead queue inventories retain
their existing names. Only source/static checks are allowed locally; authored behavior fixtures run
in GitHub Actions after complete dependency composition. The older sections below describe the
pre-recording slice and retained compatibility interfaces; this section governs recording writers.

## Operations

| Operation | Trigger | Authority, effects, redelivery |
|---|---|---|
| `applyActionEvidence(payload)` | queue `evidence.apply-action` (worker) | `system` actor for the payload's universe at the payload's epoch, rechecked under the personal lock. One transaction: read the action (experience's `READ_ACTION_FOR_EVIDENCE` port) → insert the event keyed `(universe_id, action_id)`. Evidence changes nothing a client reads, so the job advances no revision and sends no hint. A redelivery finds the key and does nothing (`already_applied`); work from an older epoch is skipped (`epoch_changed`). |
| `ingestObservations(authority, {instrumentationVersion, events})` | `POST /v1/observations/batch` | Durable intake of the recorder's `interaction.v1` events. Caller's authority under the personal lock; **idempotent per `(universe, event ID)`** (exact original-wire retry only: unchanged retries count nothing twice; changed-wire reuse refuses). Per event, in order: the exposure exists in this universe and epoch (`exposure_unknown`; foreign and unknown are indistinguishable), the event names the exposure's asset and revision (`lineage_mismatch`), the exposure is activated (`exposure_not_active`), every block ID exists in that immutable revision (`block_unknown`), interaction kinds must be declared by scroll-model `INTERACTION_KINDS` for the stored block type (`interaction_kind_invalid`), the event is not older than a week (`too_old`) and the exposure's intake limit (1,000) is not reached (`exposure_event_limit`). **Client claims are bounded, not trusted** (`observation-bounds.v1`): a future `occurredAt` is clamped to receipt time, and intervals and offsets are clipped to the wall time elapsed since activation plus 2 s; the stored payload is the bounded one (`bounded` is recorded). Each accepted event gets the exposure's next `seq`, so the highest `seq` is its input watermark. The person's root is locked once for the whole batch, so evidence's own tables are read and written with one statement each, however many events it holds; the exposure, its reading facts and its recording segment are read once per exposure. In the **same transaction** one `evidence.project-scroll-reading` job is enqueued per exposure that gained an observation (pg-boss is the only outbox). A batch over 48 KiB is refused (`PAYLOAD_TOO_LARGE`); an older epoch is refused (`PRIVACY_EPOCH_CHANGED`). Acknowledgement means **stored**, never projected. No receipt (observations are not commands), no revision bump, no hint. |
| `projectScrollReading(payload)` | queue `evidence.project-scroll-reading` (worker) | `system` actor at the payload's epoch, rechecked under the lock. One transaction: read the exposure (must be activated), its revision's reading facts and its observations in `seq` order → stop if the latest revision already covers this watermark under this policy → summarise and qualify (below) → insert the revision keyed `(exposure, input watermark, policy version)` (a conflict is a redelivery: no-op) → advance the universe revision and `pg_notify` it (the disposable hint, `eventId` = the evidence ID) → commit. Always projects the exposure's **current** watermark, so a late or duplicate job reflects everything committed before it. |
| `readEvidenceDiagnostics(authority, exposureId)` | `GET /v1/diagnostics/exposures/{id}/evidence` | **Dev-only operator surface.** Authority rechecked without a lock; reads the caller's own intake count, latest evidence revision and the universe revision. The route exists only in `OPERATOR_WORLDS` (`dev`, `stage`, `ci`, `local`) and answers `NOT_FOUND` anywhere else; the consumer UI never shows scores. |

## Qualification (blueprint §8, `domain/`, pure and property-tested)

`q = 0.5 · weighted coverage + 0.5 · min(1, active dwell / estimated reading time)`, with weights and
the estimate from the document's code-set measures (`content`'s reading facts).

- **Unique time**: intervals are merged, so duplicates, overlaps and retries add nothing.
- **Seen block**: unique visible time **while the article was active** (visible ∩ active) of at least
  500 ms and a peak visible fraction of at least 0.5; a nested block counts for its disclosure.
  Background, hidden-tab and overlay time never becomes coverage.
- **qualified**: valid lineage (checked at intake), at least one block seen, `q ≥ 0.6`, coverage `≥ 0.5`.
  A qualified result stands even with lost events (they could only have added).
- **unknown**: below the thresholds but the instrumentation is missing (no coverage report, no dwell
  report, a recorder build below the policy minimum) or events were lost (device sequence gaps): neither
  consumption nor a negative example.
- **not_qualified**: fully instrumented and short.

All parameters live in the versioned policy record `scroll-qualification.v0` (`domain/policy.ts`:
**bench values for testing, not empirical claims**); the revision stores the policy version, and a new
version is a new revision over the same input. Interactions are counted once per block and kind. The contract kind union comes from scroll-model `INTERACTION_KINDS`; intake validates the kind against the immutable revision’s block type (including nested blocks).

### Reading a v2 Scroll (D-128)

Status: **implemented**, runtime-verified with labelled fixtures on real PostgreSQL.

`summariseReading` takes each unit's rule from the reading facts: a block with `seen: {kind: 'visible',
minVisibleMs}` counts after that much active visible time (never under the policy's minimum), a block
with `seen: {kind: 'interaction', interactions}` (a call) counts when one of those value-free interactions
was reported. Calls weigh 0 in the facts, so a seen call is stored as engagement and adds nothing to coverage. A block without a rule counts as before. The policy, q and its thresholds are unchanged.
Tapping through the spine does not qualify (a property test); the option a call picked is not an
interaction kind and never reaches this module (D-063). `observedBindings` accepts facts v2 and v3 and
checks eligibility by version (`ELIGIBLE_BY_FACTS_VERSION`, kept equal to content's rule by a test).

### Reading a document v3: the shared clock (#761, D-431)

Status: **implemented**, runtime-verified with the labelled fixtures on real PostgreSQL.

Folio shows several beats at once, and under the per-unit clock each of them earns every moment it is on screen, so a
skimmer qualifies a whole screen at once (Folio README 7.2). A reading of a document v3 (reading facts v4, whose units
are beats) is qualified under `scroll-qualification.shared.v1` in the legacy clock domain and
`scroll-qualification.shared.recording.v1` in a recorded session (`policy.clock: 'shared'`; one label per domain, as
for v0 and `recording.v1`): each
moment of active visible time is divided between the beats on screen in proportion to their weight (their words), and a
beat counts once its **share** reaches its own minimum (40 % of its words' time) and the 500 ms floor, and its peak
visible fraction reached 0.5 (`sharedVisibleMs`). The thresholds, q and its weights are unchanged. Folio README 7.2's
table holds: a skimmer (four beats a screen, six seconds a screen) qualifies under the per-unit clock and not under the
shared one; a fast and a careful reader qualify under both. v1 and v2 readings keep their policies and their numbers.
A `scroll-document.v4` is read by the same rule on its paragraphs (reading facts v5, unit `story-paragraph`, D-526). Version 4 means a
document v3 and stays so.
`observedBindings` accepts facts v4 and v5 only from a shared-clock row, and a shared-clock row only for those two.

## Tables, jobs, lock order, erasure

| Table | Holds |
|---|---|
| `evidence.action_events` | One row per applied Save/Unsave, keyed `(universe_id, action_id)` |
| `evidence.observations` | Accepted observations: `event_id` (unique per universe), recorder session and device sequence, `exposure_id`, per-exposure `seq`, kind, bounded payload, `occurred_at`/`received_at`, `bounded`, epoch |
| `evidence.encounter_evidence` | Evidence revisions: `revision`, `input_watermark`, `policy_version`, `qualification`, `q`, `coverage`, dwell, reading estimate, a bounded summary (seen block IDs, interactions, reason codes), epoch |

Queues (`events.ts`): `evidence.apply-action` and `evidence.project-scroll-reading`, each expiry 60 s, 8
retries with backoff from 2 s, dead letter `<name>.dead`, retained 7 days queued / 2 days completed.
Lock order for recording writers: personal root → own account UPDATE → fresh recording capability; exposure/facts are read inside that scope. Erasure: the three
tables and both queues' payloads per universe (`adapters/erasure.ts`); raw observations are not promised
replayable forever.

## Reel observations

Status: implemented, CI-tested against real PostgreSQL. Related: S2.4.

`reel.playback` carries bounded pairs of continuous active-time and media-time intervals, without text
or playback position shared to peers. Intake applies the same scope/epoch/activation/lineage/batch
idempotency and elapsed-time bounds; media endpoints must lie inside the admitted duration. Scroll
kinds cannot use Reel facts or vice versa. The existing durable projection queue dispatches by the
admitted revision's facts. `reel-qualification.v0` computes unique visible media / duration, capped by
unique active time, with experimental q≥0.6. Overlap, loops and duplicate delivery add no unique media;
missing/gapped instrumentation leaves short encounters unknown. Consumer navigation/open/grant renewal
is not evidence. Diagnostics retain q, unique media, active time, duration and policy version.

Since #674 slice 5.1 (D-421) a Reel's summary (`v: 2`) also records `watched`: the unique media windows that were
met, as disjoint `[from, to]` millisecond pairs (`reel-watched.v1`, `domain/reel-summary.ts`). Intake clips each
sample's media end to its active length, and a player's position jitters, so consecutive samples of one continuous watch
leave gaps of a few milliseconds; gaps of up to 100 ms, the most the wire allows between a sample's media and its active
time, are joined first. Then the windows are rounded inward to 100 ms and the 32 longest are kept, so a stored row never
says more than was watched. A larger gap (a seek, a stall, a dropped sample) stays a gap. The list is empty when the media
reported, as reported and before any joining, is longer than the active time that could have produced it, since one viewer
cannot be at two positions in the same moment. q, the qualification and every threshold are unchanged. A row written before this version has no windows and
binds no facet; it is not rewritten, and the next observation of the exposure writes a new revision that has them.

## Activity and prepared routing context

Status: implemented, CI-tested against real PostgreSQL. Related: migration 0019, #234.

`activity.v1` (D-191, implemented; CI-tested against real PostgreSQL, not yet run on dev) keeps q, Like L, bookmark B,
confirmed Share S (currently 0), deliberate horizontal H and separated return R independently. Routing activity is
`min(3,q+.5L+1.5B+S+1.5H+2R)`; H now counts only when the exposure the move left has coverage of at least 0.5 in a
measured reading (`continuationCredit`), so swiping Parts 1 to 3 without reading adds nothing. `activity.v0` is the
same without that bar; its revisions are kept and not rewritten, and a credit committed in an exposure's base stays.
A new revision names `activity.v1` (migration 0082 widens the pin of 0019) and its input vector names the rule;
`experience.navigation_transitions` keeps `activity.v0` because it records the fact of the move, not the credit.
unknown q remains null and never becomes qualification or usable format measurement. H belongs
once to the activated **source** of an actually activated series/related destination. Variants,
offers, failures and Back add no H. R belongs to a new explicitly activated return at least 30 min
after the most recent actual same-explanation encounter; legacy/direct open and parked restore add
none. These defaults are experimental routing policy, not formation or learning measurements.

Ordinary IDs-only `evidence.project-encounter-activity` jobs are enqueued in the same root transaction
as activation, linked action correction or new qualification revision. They recheck live authority,
epoch and actual activation, then project latest state. The independent input vector contains
qualification revision, original action revision, navigation linkage revision, actual attribution
watermark and policy. No fake observation is inserted to advance qualification. Duplicate/out-of-order
jobs with an already-current vector do nothing. Required job failure rolls its originating commit back.

| Personal table | Purpose / bounded indexed query | Growth / retention / erasure |
|---|---|---|
| `activity_revisions` | Immutable separate input vector, original channels, capped routing value; exact exposure/revision/hash keys | One per changed vector; bounded JSON; retained personal audit, full erasure |
| `activity_current` | Current owned epoch/exposure -> matching revision FK | One/exposure; erase after topic contributions, before revisions |
| `topic_contributions` | Current weighted capped value + independent original channel contributions and measured/qualified flags | <=16 actual attributed topics/exposure; sum topic weights<=1 enforced by content; replacement rather than additive replay |
| `topic_context` | Scope/topic decayed activity and independent channel aggregates; per-topic-format Q/O; since 0121 `log_weight` and the top-interest index | One/topic; exact requested topics<=100; update affected union<=32 topics, no lifetime scan; top-K read is an index range scan |
| `interest_rollups` (`0121`, D-420) | Per-system and per-person sum of the topic rows (same shape as `topic_context` plus `log_weight`), written in the same transaction; read by primary key | <=1 row per system a person has touched, plus 1; erased with `topic_context` |
| `topic_format_cells` (`0082`, D-192) | Measured/qualified encounters per (topic, kind, play level), beside the `topic_context` counts, which are their parent over every level. `topic_contributions.play_level` records the level an exposure was counted at, so a correction moves its counts between cells. Reading only: no pick, result, spark or tier (D-063) | <=6 rows/topic; requested topics<=100; erased with `topic_context` |

**Play-level cells** (implemented; CI-tested against real PostgreSQL, not yet run on dev). The play level (`plain`,
`stage`, `game`) of the Scroll read comes from Content (`READ_PLAY_LEVEL`, derived from the immutable revision), so a
Reel and every v1 Scroll count as plain. Personal Context hands the cells to Composer as four fields each. A process
from before migration 0082 counts the parent and not the cell, so a correction never takes a count below zero.

Activity uses a 14-day half-life. Late qualification, original action toggles or metadata corrections
replace the prior exposure contribution at the **same evaluation time**, including per-channel
aggregates. Per-topic-format O counts usable qualification measurements and Q qualified encounters;
unknown measurements enter neither. Format twins retain one explanation identity for established
novelty and do not fabricate conceptual variety.

`ReadPreparedActivity` is retained for direct legacy compatibility fixtures only (explicit
`legacyPreparedRead: true`; absent from shipped providers). Its bounded read contains: actual latest 20 activated
encounters within 24h, indexed candidate-relevant established explanation/facet probes independent
of the 24h window, requested-topic aggregates, candidate-bounded current Hide and scope watermark.
Hide is read only for supplied actual candidate asset IDs (<=100 unique UUIDs), with a separate
selected-Hide recheck at navigation commit. Historical attribution is metadata, never opening permission.

Rollout requires an explicit root-controlled `ReconcileEncounterActivity(authority,{after?,limit})`
call. It visits <=100 actual activated IDs per invocation, rechecks epoch, and enqueues the **same**
normal job only for missing/stale vectors without pending work. Its page cursor/examined/queued/
pending/metadataGaps/watermark report page enumeration and outstanding work honestly; page completion
is not proof jobs finished. Metadata gaps remain unknown. No automatic scheduler or swipe-time history
scan exists. Parent rollout must reconcile after metadata publication. No runtime invocation was
performed by this source task. Rollback stops new consumers/jobs; retained factual metadata is not
fabricated qualification. Migrations 18/19 are additive and require the complete ordered deployment
prefix, including separately owned 15 before dev rollout.

The erasure inventory includes all four activity tables and ordinary/retained/dead activity jobs.
Full erasure removes them before Experience's exposure roots. No formation, Planet, provider,
assessment, selective history-clearing, or client UI is implemented here.

Activity idempotence compares only the currently applied vector under the personal root lock.
An actual reversible attribution correction A->B->A appends three immutable monotonic revisions,
even though the first and third hashes coincide. Hash equality with older audit history is not a
uniqueness rule. The new current pointer and weighted scalar/channel/Q/O replacements commit
atomically; final redelivery of already-current A does nothing and creates no qualification row.


## Long-term interest: the top-K index and the roll-ups (D-420)

Status: implemented, CI-tested against real PostgreSQL (unit, integration, the simulation lab); not yet run on dev. Related: #674
slices 4.2 and 5.2, migration 0121. Reading only (D-063): no pick, result, spark or tier is a column or an input.

Composer policy v3 selects candidates from the person's top long-term interest topics, so "the person's top K topics now" must not read
every topic they have met. `evidence.topic_context.log_weight` is `ln(activity) + ln2 · evaluated_at_ms / half_life_ms`, **derived by a
`BEFORE INSERT OR UPDATE` trigger** (`evidence.derive_log_weight`), so any writer, an older binary in the deploy window included, leaves it
correct whatever it names (`logWeightOf` is the same formula for the read's floor, and `NULL` while the activity is 0). Every row decays by
the same law, so ordering by this key is ordering by decayed activity at any later time, and the rows holding at least a floor of decayed
activity at `now` are the rows above a fixed key. `ReadTopInterestTopics(limit ≤ 64, evaluatedAt, minActivity = 0.05)` is therefore one range
scan of `topic_context_top_interest` (`universe_id, privacy_epoch, log_weight desc, topic_id`, partial on `log_weight is not null`): no sort,
and it stops at `limit` whatever the number of topics. Measured on disposable data: for one person with 20,000 topics the plan is an Index
Scan with no Sort that returns 32 rows from 35 buffers in 0.03 ms (the same ranking by sorting decayed activity read all 20,000 rows, 527
buffers, and took 131 ms), and the whole read including the personal scope entry takes about 1.6 ms (`interest-rollups.test.ts` asserts the
plan and the result; hosted CI does not assert the time).

`evidence.interest_rollups` (`level` `system` or `person`, `subject_id` the catalogue system or empty) has the shape of `topic_context`
(decayed activity, channels, reel and scroll measured and qualified, `log_weight` by the same trigger). `makePersistActivity(catalogue)` writes it in the same
transaction as the topic rows. A roll-up is the sum of the topic rows beneath it, so a system less one topic is "the rest of the system", and it
is changed by what each topic **was counted as**: every topic row stores `rollup_counted`, the activity (and time), channels and counts it last
contributed, and a write adds the topic's new state and takes away exactly that, never a value the roll-up did not hold. A topic an older binary
changed without counting it is corrected by the next write of the new binary (the stale counted state goes, the current one comes), and a topic
nothing counted yet (`NULL`) is added whole. A roll-up that would go negative, or is absent for a topic that was counted, has lost something
(a deleted row, a restore): the person's roll-ups are rebuilt from their topic rows in that transaction (`rebuildInterestRollups`). The system of
a topic is Content's catalogue (`systemOfTopic`); a topic the catalogue does not hold counts for the person only.
`ReadInterestRollups(systemIds ≤ 100, person, evaluatedAt)` reads the primary keys. Both reads are decayed to the time asked and clamp a row
stored after it (clock skew) instead of growing it. Personal Context serves them to Composer (see its README).

**Migration 0121 holds no long lock.** The columns are nullable with no default, the new table is empty, the index is partial on `log_weight is not
null` (so on the existing rows it starts empty and building it is one cheap scan), the `composer.decisions` pin is added `NOT VALID` and not
validated (every existing row names v0 to v2; every new row is checked), and nothing backfills a large table. Rows that exist when it runs have no
key, no counted state and no roll-up; **`node dist/operator.js evidence rebuild-interest-rollups [--max-universes <1-5000>]` fills them**: for each
person with topic rows, in a page of 50 persons at a time, one transaction under that person's own personal scope (the account, epoch and root lock
rechecked, so it never runs beside their projection), it streams their topic rows in pages of 2,000, sums them by catalogue system and for the
person, replaces their roll-up rows and stamps every topic row as counted as it is now (which lets the trigger derive `log_weight` for rows no writer
touched since the migration). It is idempotent (a second run writes the same rows), counts only, stops at `--max-universes` (default 1000) and says
whether the scan finished. **Run it after the deploy that applies 0121 and before a world sets `KS_COMPOSER_POLICY=v3`**, and again after any
rollback to a binary that does not write roll-ups (docs/v2/operations/environments.md, "Switching Composer policy v3 on"). Until it has run, an
existing person's roll-ups lag and their top-K read lacks rows no writer has touched; v3 is off, and a world that runs v3 without it reads no system or
person prior for that person (it reads what v2 reads).

Erasure: `interest_rollups` is in the erasure inventory beside `topic_context` (Clear and account deletion delete both by universe; a test clears a
person and finds neither).

## Feeding Personal Context

Status: implemented, CI-tested against real PostgreSQL. Related: migration 0020, #235.

Evidence publishes a minimal backend-only `ActivityDerivedInput` under its existing personal root
transaction. The required shipped API/worker effect is the personal-context owner; no Evidence
adapter writes its tables. Activity replacement, derived structural replacement and one scope
revision/hint commit together. Failed derived work rolls the whole transaction back. Isolated
pre-context fixture assemblies may omit the effect; both shipped compositions explicitly bind it.
Current Evidence redelivery still reconciles a missing/stale personal-context contribution, without
appending duplicate activity. Unchanged source and derived state cause no revision or hint.
The explicit bounded reconciliation page now checks both owners' input currency; pending work and
metadata gaps remain explicit. It does not assert that queued jobs completed.

`ReadActivityStatistics` returns exact requested topics≤100, A plus independently decayed original
channels and source-owned Q/O evaluated at the same explicit time. PC derives I/F for its snapshot;
qualification and activity arithmetic remain unchanged. `ReadRecentTopicIds` uses the Evidence-owned
0020 `(universe,epoch,evaluated_at DESC,topic_id)` index, returns≤100 IDs, the selection policy
`recent_projected_topics.v0` and `hasMore`. It selects projection recency, never global highest A
from rows measured at different times. The transactional index creation needs a reviewed rollout
window with the migration's bounded lock/statement timeouts; no concurrent-creation workaround or
rewrite of 0019 is used.

`ReadObservationTail` accepts≤20 caller-provided actual recent exposure IDs and returns≤20 event/
exposure/sequence references, plus `hasMore`. Indexed observation sequences already covered by an
evidence input watermark are excluded. This is a private, routing-only pending tail, never formation,
qualification or another contribution. Source bodies and peer playback/navigation are absent.


Production navigation now requires Personal Context's READ_COMPOSER_CONTEXT capability. Evidence
continues to supply its owned statistics and routing-input ports to PC, but the former prepared
activity reader cannot be selected as a runtime fallback. This wiring change alters no evidence
qualification, activity arithmetic, projection policy, queue, table or erasure behavior.

Planner material-change callback (#236): after an actual activity/PC change and scope revision
advance, shipped API and worker composition invoke the Planner request facility in that same
transaction. Deduplicated unchanged projection invokes nothing. A callback/job failure rolls
Evidence, PC and revision back; the callback supplies no harness and writes no evidence.

## Observed static coverage

Status: implemented, CI-tested against real PostgreSQL. Related: #237, migration 0023.

The shipped activity composition prepares a separate `observed-static-coverage.v1` certificate,
without changing qualification policy, q, scalar/channel/Q/O arithmetic or activity input hashes.
Only the exact latest owned qualified Scroll revision under the personal root is considered:
accepted summary-v1 seen block IDs (the existing 500ms active-visible intersection/peak 0.5 policy),
qualification-policy lineage, immutable Content facts v2 and the reviewed current exact mapping.
Each binding requires ALL mapped static top-level paragraph/quote/callout IDs in the persisted seen
set. Partial qualified reading cannot credit unseen facets. Heading, disclosure descendants,
interactive states, arbitrary topic tags/prefixes, social/supply and unviewed assets confer none.
A Reel's certificate is made the same way from its own evidence (#674 slice 5.1, D-421): the latest owned
qualified Reel revision (`reel-qualification.v0` or `.recording.v1`, q at least 0.6), Content's current mapping for that
revision and the Reel's reading facts. Each binding names the media window of every segment it requires
(`requiredSpans`, beside `requiredBlockIds`, which are segment ids `s1`, `s2` ...). A binding counts when the viewer
watched every one of those windows (`reel-segment-seen.v1`, `domain/coverage.ts`): the window is estimated from the
narration, because Cutroom reports no shot times, so it is widened by one second each way within the Reel, and at least
95% of that widened window must have been watched. The first and last half second of the Reel are not required of a
window that reaches them: a player starts a few hundred milliseconds in and the last report ends before the media does. Watching the first 26 seconds of a Reel credits the segments in
them and no later one; aggregate media time still cannot locate a facet, which is why the windows are recorded.
The certificate, its checks (`CheckCoverageEvidence` and the recording check, which accept a Reel row by its policy and
judge the windows from its stored summary) and its size bounds are otherwise a Scroll's.
These are observed coverage facts, never learning, understanding, belief or identity claims.

Certificates bind universe/epoch/activation, exact asset/document/provenance/explanation/framing,
Evidence ID/revision/watermark/policy/summary digest, facts v2 digest, current mapping head/digest and
catalogue/meaning identities. Max 16 bindings/80 seen IDs and 16KiB serialized certificate; unsupported,
missing, malformed or unapproved content remains unavailable. Content's shipped semantic approval
list remains empty. No source/map is admitted by this consumer.

The required PC effect applies both projections in the existing activity transaction. Even if the
activity hash is unchanged, independent coverage currency is compared: map-only correction is
reconciled by the existing explicit<=100 exposure page and same ordinary queue. Current real
activity ID is reused, no extra activity revision is fabricated, and unchanged combined state
advances no revision/hint. Failed coverage work rolls back the combined transaction. Positive apply
holds Content current-head SHARE authority and rechecks latest Evidence after lock waits. No new
queue, Content-personal fanout, network/provider wait or swipe-time history reconstruction exists.
Evidence's `CheckCoverageEvidence` capability batch-checks<=1000 exact current certificates using
indexed latest-row probes; other owners never read Evidence tables directly. PC's live trusted
proof read additionally revalidates/locks Content authority until caller commit. Stored reference
counts alone never authorize geography after a correction/retraction/withdrawal.

A current descriptor or accepted activation/session alone is not an activity source. Explicit projection returns `no_current_source`, and reconciliation examines without queuing or changing metadata-gap counts, until an exact current qualification pointer (including an actual unknown qualification), non-NULL channel decision, or actual same-generation H/R exists. This refusal precedes credit/cache reads and preserves committed heads and effective credit. An explicit false channel decision remains a correction source; NULL does not become zero credit.

## Selecting the recording channel

Status: implemented in source and CI; not exercised on a running system. Related: migration 0044.

The real Activity provider now requires Experience READ_RECORDING_CHANNEL_SELECTION. For each
positive effective L/B it uses at most two exact current asset/channel probes, requiring the
selected exposure and matching explicit origin action. A legacy_unknown result can only retain
its already committed baseline channel, never add a positive override. Current necessary flags
and refreshed Content metadata cannot create certification or repair historical attribution.
The existing own committed baseline/current segment qualification and PC four-method effect
protocol remain distinct. Grouped synchronous corrections use at most two exposure deltas, one
revision/material effect and no independent notice. The deferred SQL positive-credit guard also
checks final current pointer/certificate rows; sealed source heads are untouched. No queue,
provider authority, history scan, backfill or recording control is added. Hosted real-graph
fixtures, complete DI/process replacement and runtime acceptance remain separately required.

The Activity provider also requires the actual Identity lifecycle read before any segment projection.
A genuine current mode 1 root missing its witness is not_ready: jobs/read preparation create no
new projection, while producer necessary commands remain available with ineligible origins.
Session/queue/grouped effect entry points fail if called as collection on not_ready authority.
This is separate from missing providers, corrupt protocol or forged/closed scope refusal.
