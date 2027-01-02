# Geography (Cartographer)

Geography owns the places in a person's universe: systems, their organising stars, planets, regions
and routes. It decides when reading is enough to form one, records every change as an immutable
delta, and offers the unlabelled dust cues that come before a system. Scene projection, rendering,
navigation and sharing belong to other modules. It also groups a person's stars into clusters and superclusters. Decisions: D-033, D-038, D-052, D-104, D-105, D-409, D-416, D-446, D-447. Tracker: #237, #467, #674, #871.

A `runtime-verified` mark that names a day and a run folder (`journeys-v3`, `dev-check-N`, `fidelity-v3`, `room-journey`, `mod-steps`) was seen on dev on that day. The folders are on the coordinator's machine, not in the repository; `docs/v2/design/fidelity-v3.md` records what the screens looked like.

Status words used below: **implemented** (in source, covered by `checks`), **runtime-verified**
(seen working on a running API and worker), **planned**.

## How reading becomes places

| Stage           | What the person has done                                                           | What they get                                                                                                            | Status                                                                |
| --------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Dust            | One qualified encounter under a topic of a system that is not established yet      | An unlabelled cue from the `emerging` read                                                                               | implemented, runtime-verified locally and on dev (2 Nov, fidelity-v3) |
| System and star | Two distinct qualified explanation units under one system                          | The system and its organising star                                                                                       | implemented, runtime-verified locally and on dev (2 Nov, fidelity-v3) |
| Planet          | Three distinct units under one planet that cover two of its facets                 | The planet                                                                                                               | implemented, runtime-verified locally and on dev (2 Nov, fidelity-v3) |
| Region          | A supported facet of a formed planet                                               | The region                                                                                                               | implemented, runtime-verified locally and on dev (2 Nov, fidelity-v3) |
| Route           | Support at both ends, two formed planets of one system                             | A route, only if the model proposes it                                                                                   | implemented                                                           |
| Quiet           | The latest support is more than 30 days old, whether or not the person reads again | The place goes quiet; it is never removed. A Cartographer run or the quiet sweep sets it (see Quiet without new reading) | implemented                                                           |

The thresholds are the experimental policy `geography-passive.v1` (`domain/policy.ts`). A unit is a
canonical `explanationUnitId`. Variants, a Reel and its Scroll twin, witnesses and replays are the
same unit. No Like, quiz, return visit, inventory tag, share, generation, other person or
provisional input counts. Unrelated topics never form one planet. A Reel is trusted facet support
like a Scroll (#674 slice 5.1, D-421), for the facets whose required segments the person watched, so a reader who has
only watched Reels forms a system and a planet. A Reel and its Scroll twin are one unit and count once.

## One journey

1. Evidence qualifies an encounter and Personal Context projects it. In the same transaction Personal Context marks the
   topic dirty when a trusted support key of it gains or loses a reference (`personal_context.coverage_dirty_topics`), and the
   material-change hook (`GEOGRAPHY_MATERIAL_CHANGE`) records a new desired revision and makes sure one run exists for the
   person. Further changes coalesce into that run. A new run's wake waits until `geography.state.next_run_not_before`, which
   every settled run sets 30 seconds ahead (`domain/pacing.ts`, D-052). Reading that keeps arriving is therefore one pending
   run, not one run per encounter. An explicit request is not paced: it marks every topic that has support dirty, starts a run
   at once when none is pending and otherwise joins the pending one.
2. The worker (`geography.cartograph`) claims the run and, in a short transaction, freezes a context of **what changed**: the
   newest dirty topics (at most 16, `EVALUATION.topicsPerRun`), the newest few support keys of each facet of each
   (`READ_COVERAGE_INPUTS`), their exact trusted supports (`READ_TRUSTED_COVERAGE`, which checks Evidence and Content under the
   person's root), the stored places of those topics found by key, and the identities the rules may form. Nothing else is read:
   not the catalogue, not the rest of the person's history. The one exception is grouping (D-446): one query asks whether any
   of the person's stars waits for a group, and only when one does, or a star is due, are their stars and groups read. A reader whose dirty set is empty gets a context with nothing in it;
   a reader with no coverage reference at all settles the run as `no_support_yet` before any coverage is read. The context is
   frozen when the run starts, so a run that waited sees everything that arrived while it waited. More dirty topics than one
   run takes stay dirty, and the settled run starts the next one, paced (see What a frozen context holds).
3. Formation is the rules' decision (D-038), so a model has something to choose only when a place is
   due, or a star waits for its groups to be named (D-446). With neither, a reading-triggered run asks no model: it applies any activity change by the
   rules, or settles `insufficient/no_changes`, with no ledger run. An explicit request
   (`REQUEST_CARTOGRAPHY`) asks the model even then. That is a latent operator path: nothing in the
   product calls it yet, and the mark is read from the person's latest desired source when the run is
   claimed, so reading that arrives before the run starts overwrites it. Only a run's first claim can
   skip the model.
   Otherwise the role `geography.cartographer` asks the model for a `cartographer-proposal.v1`. The
   context lists the places the rules entitle as ready `due` operations. Code applies all of them
   whatever the model returns, so the model returns only what it adds, which is a route. It never
   chooses a label (D-478). An empty answer is the normal reply. The answer is judged
   with the due operations merged in, so a route to a planet that is only due is valid. No model call happens
   inside a database transaction.
4. Code picks what to apply (`planFor` in `application/run.ts`) and records it in the run's
   `outcome`:
   - `applied`: a valid proposal that already covers what the rules require;
   - `applied_with_rules`: a valid proposal plus every place or activity change the rules require
     that it left out (`reconcileWithRules`), label corrections included. An empty answer, the normal reply, lands here;
   - `applied_by_rules`: the rules alone (`requiredChanges`, canonical catalogue labels), when the
     model gave nothing usable (invalid output after one repair, provider failure, quota, budget,
     the role's failure brake), or when its proposal conflicts with the rules (two operations on one
     place) or cannot share a delta with them (more than 32 operations);
   - nothing for an `unknown` attempt. It may still be reconciled, so the run stays `unknown` until
     an operator resumes it.
5. One revision-checked transaction rechecks the owner, epoch, geography revision and the whole
   current authority, applies all operations, writes the delta, advances the personal revision,
   enqueues `geography.publish-delta` and calls `GeographyApplied` so Scenes can project. Any
   failure rolls everything back, including the ledger closure. Reading that arrived while the
   model worked does not void a proposal: it applies when every operation still holds on today's
   authority, and the later reading gets its own paced run. Withdrawn or retracted support, or a
   correction that changes a binding, makes it `stale/source_changed`, and only then is a valid
   answer cancelled. A new coverage head that changes only the catalogue digest is not a correction
   (D-406).
6. An answer that is unusable with nothing due settles the run. The next qualified encounter
   starts another one, which waits its interval. Only an `unknown` attempt holds a run.

The harness can also refuse before it admits a run (`provider_unavailable`, `role_invalid`,
`run_invalid`, `run_mismatch`, `context_invalid`, `context_insufficient`, `request_too_large`). No ledger run or attempt exists then,
so there is nothing to close. When accounting proves nothing is retained, the rules are applied under
the claim's own authority (same checks, same transaction); with nothing due the run is released with
the refusal as its outcome. A refusal that does come from a ledger run which is already closed is
settled the same way, without a second close. If the ledger run was closed under the run (the idle
sweep), nothing can be applied under it; the run settles by the rules the same way, once accounting
shows no live attempt.

## What a frozen context holds

Formation is a pure, deterministic function of the pinned catalogue, the exact trusted supports of the topics being evaluated
and the stored places (`application/context.ts`, #674, D-416). It costs what changed, never what the catalogue or a person's
history holds, so it works for a person with thousands of topics and years of reading:

- **Evaluated topics** (`evaluated.topics`): the newest dirty topics, at most `EVALUATION.topicsPerRun` (16). For each, the
  newest `EVALUATION.keysPerFacet` (3) support keys of each facet are probed (`last_activated_at` orders them), so a heavy
  re-reader's cost is the topics read and the library's units under them, never how much they have read. The newest key of a
  facet decides a region and a place's last support, and a planet needs three units over two facets, so a facet with more keys
  already holds enough: bounding by facet changes no place the rules form and no activity they set while the keys read are
  trusted (`domain/formation.test.ts`, a property over random readings).
- **Neighbours** (`evaluated.neighbours`): when a place of a touched system could be created now (the system is not formed, or a
  planet is due beside a formed system), or the system's stored last support is newer than anything read under it (support was
  just lowered), the run also reads up to 8 other supported topics of that system, the most recently supported first, one key of
  each facet. They are read, not evaluated: a neighbour that was dirty stays dirty. A formed system with nothing due beside it
  reads none, so the steady state of a heavy reader is the touched topics alone.
- **Facts** (`facts`): the catalogue entries of the topics with support or a stored place and their systems (`facts.catalogue`, with every
  facet of each topic, from one release of the topic catalogue, D-419; a node's formation thresholds `systemUnits`, `planetUnits`,
  `planetFacets` are in the slice only where they are not the defaults 2, 3 and 2, and `formationEligible` reads them), the supports,
  the candidates (a slot with a derived id and its name as the only label) for each system, star, planet and the regions that are supported or
  established, the stored places loaded by semantic key (a topic's system, star, planet and the regions of its facets), and the
  routes already joining those planets. A system's and a star's stored last support is carried in `carriedSupportAt`, so reading
  one topic never makes the system look older than reading of another under it.
- **The pinned release** (`catalogueRelease`): the catalogue release the context was frozen against. The re-check at apply reads that
  release (`Catalogue.release(n)`), not a newer one, so a topic or a wording released in between never changes a decision already made;
  a context frozen before releases existed reads the current release, which for the seeded catalogue is the same. A support whose
  recorded meaning is no longer the current wording, and was not declared the same meaning, supports nothing (`acceptsMeaning`). A topic
  the release retired leaves the slice and forms nothing new.
- **Proof**: each support's witnesses (their digests name the certificates, which stay in Personal Context), a few hundred
  bytes a support. An operation cites at most 20 supports (`PROOF_REFS`): the newest of each facet, then of each distinct unit,
  then the newest of the rest, so 32 operations fit the 64 KiB a stored proposal holds and a place's row the 100 references it
  allows. A place with 20 supports or fewer cites all of them.
- **Identities**: a stored place keeps its id. A new place's id is an HMAC of the universe's place secret (created at the first
  run, in `geography.state.place_secret`, erased with the state by Clear and erasure) and its semantic key, formatted as a UUID;
  a new route's id is an HMAC of the sorted pair of the two planets' keys. Every evaluation of the same facts derives the same
  ids, so there is no table of allocated slots or pairs, and an id names nothing without the secret (`domain/ids.ts`).

The apply re-reads exactly the topics (and neighbours) the context froze (`evaluationOf`) under today's authority, so its facts
are the same facts and a proposal applies when every operation still holds (D-052). Evidence that arrived during the run has
a higher dirty revision than the run's read, so it stays dirty and gets its own paced run. A context bigger than 500,000 bytes
takes fewer of the dirty topics (halving until it fits), and one topic that alone does not fit is refused as
`context_too_large`. A context frozen before incremental evaluation (no `evaluated`) is read as the topics of its supports and
planets, and is finished as before.

## Run outcomes

A run that ends without a place says why in `geography.runs.outcome` (and `ops.geography_runs`). Most
are `insufficient`; none needs an engineer except the limits.

| Outcome | Meaning |
|---|---|
| `no_changes` | Nothing is due; reading alone does not ask a model |
| `no_support_yet` | The person has no coverage references yet. Healthy. No coverage was read and no context built |
| `no_trusted_support` | The topics read have references but none is current trusted support (content withdrawn, a map corrected), and neither is any of the reader's 8 other most recent topics (a sample of one key of each facet, `evaluated.otherTrusted`; the sample never enters the facts). The evaluation is complete: places keep their activity, nothing is applied unless an activity change is due. When the sample does find trusted support the run records `no_changes`, so one withdrawn Scroll among a reader's newest topics is not a fault of the watchdog's `geography_insufficient_repeat` |
| `coverage_limit` | The trusted read cannot hold even one probe's proof |
| `coverage_authority_changed` | Content or Evidence moved while the proof was read; the next reading tries again |
| `structure_limit` | More than 1000 places, or routes and aliases, in one universe (counted, not loaded) |
| `context_too_large` | One topic's context alone would pass 500,000 bytes (a run takes fewer dirty topics until it fits) |
| `applied_by_rules_context_limit` | The context does not fit one model request, so no model was asked, and the rules applied what was due |
| `context_limit` | The same cause with nothing due: no model was asked and nothing was applied |
| `context_unreadable` | The stored frozen context is missing or for another scope |
| `disabled`, `provider_unavailable`, `request_too_large`, ... | Role switched off, or a refusal before admission (see One journey) |

Runs written before #674 may say `coverage_unavailable`, which covered the six causes above, or `discovery_limit`, which no run records now.

## Somebody without the Universe

Feature control (D-522, [access](../access/README.md)) can leave a person without the Universe. Their reading is still kept and its topics are
still marked dirty, but `GEOGRAPHY_MATERIAL_CHANGE` asks `MAY_BUILD_MAP` first: no run starts, so no model is asked and no scene is drawn. A run
that waits in the queue asks again when it starts and ends there (`without_universe`); one that is already going finishes and starts no other. A
move that was bound to a region ends as when that region is gone. The places they have stay stored. The quiet sweep goes on, by rules only.

When they get the Universe, `geography.build-waiting-maps` starts a run for each person whose marked topics wait, and that run starts the next
until none is left. The API queues it in the transaction of the save; it also runs every 15 minutes, which finds a save made by a command on
the server. `tests/integration/modules/universe-catch-up.test.ts` proves that the map is the one of a twin who always had it.

## Quiet without new reading

A person who stops reading would never start a Cartographer run, so a run alone could never show a place going quiet. The quiet
sweep (D-104, D-105, D-416) closes that gap by rules alone, place by place. Status: **implemented** (CI integration on real
PostgreSQL); **planned** for runtime verification on dev.

1. Each `geography.objects` row stores `last_support_at` (the newest support activation under the place when its topic was last
   evaluated; a system's and a star's is the newest of what was read and what was stored, or, when their support was just
   lowered, what the other topics under them hold) and `quiet_check_at` (when the place next needs a look: its last support
   plus 30 days while it is active, now while its stored activity differs from what its support implies, null for a quiet place
   or one with no support). Every apply, every settle and every run that evaluates a topic rewrites them (`placeSchedules`). They
   are scheduling state, never evidence, and never leave the server.
2. `geography.sweep-quiet` (pg-boss cron every 15 minutes, worker) makes one indexed query (`geography_object_quiet_due`) for
   the oldest 500 places whose `quiet_check_at` has passed, across universes, and takes up to 100 such pages a pass (50,000 places a
   pass, 4,800,000 a day; see `QUIET_SWEEP`). The places of a universe that no run holds, whose
   account is active, that is not being cleared and whose recording is on go to `geography.settle-quiet` jobs that name them (at
   most 32 a job), in the same transaction, and their `quiet_check_at` moves 30 minutes ahead (a lease). The places of any other
   universe wait: those of a universe a run holds 5 minutes (the run settles within minutes, so the next pass tries them), those of a
   universe that is paused, being cleared or suspended a day. Every row a page looks at leaves the head of the index, so a page reads
   at most 500 rows however many universes are refused. It reads no support. A place a settle could not read (its topic has no
   support, or its support could not be read) backs off an hour, doubling up to a day, and is let go after the sixth look (its next
   look is cleared until reading stores its schedule again, `quiet_attempts`); a place with no support is no longer looked at daily
   for ever. **Capacity.** A migration-day backlog in which every place that is not quiet is due once drains within a day up to
   4,800,000 places, which is about 96 non-quiet places for each of the 50,000 universes the operator's cost tests use; a development
   database (tens of universes, at most 1000 places each) drains in its first pass or two. A page is one indexed query and at most 16
   settle jobs (about 150 ms), so a full pass takes about 15 s against the queue's 120 s, and the 1,563 settles it hands over are
   drained by the workers between passes.
3. `geography.settle-quiet` enters the personal scope as a system actor and rechecks the account, epoch and the recording
   generation the sweep saw. It reads the **topics of the named places only** (a planet's or a region's planet's topic; a system's
   or a star's most recently supported topics) through the same evaluation a run uses, and applies only `activityChanges`
   (`domain/quiet.ts`), the same pure rule the Cartographer's `requiredChanges` uses, through the same `applyProposal`. One
   immutable delta with no run, the revision stamps (only `activityRevision` moves), a scene-projection job and a publish job
   commit together. With nothing due it stores the corrected times and moves no revision. A place whose topic could not be read
   waits a day. No model call, no ledger run, no network wait. A settle never clears a dirty topic: a creation that is due belongs
   to the run that owns it.
4. It stands aside, and changes no place, delta or revision, when recording is paused, when `KS_CARTOGRAPHER_ENABLED` is off, or
   when a Cartographer run holds the universe (a delta under a run's frozen context would void its answer). The only thing it
   writes then is the places' own `quiet_check_at`. With the role off, the sweep does nothing at all. Places settle within a day
   after the obstacle ends. Paused time counts toward the 30 days: the server keeps no record of reading while recording is paused
   (D-083). More than 32 changes settle over several passes. A job queued before places were scheduled one by one (`v: 1`) names
   no place and is ignored.

Inactivity changes activity, never existence: ids, labels and origin transitions are untouched. A new encounter after quiet starts
a Cartographer run as before, and that run sets the places it supports active again. A place whose support is all gone keeps its
activity and its last support time stays what it was. "Everything is where you left it" stays on the device. Before this slice the
sweep's schedule was `geography.state.next_quiet_at`; the column and its index stay, unread and unwritten, for a release that
still reads them.

## What the model may propose, and what code checks

The model may use eight typed operations: `create_system`, `establish_star`, `form_planet`,
`add_region`, `connect_route`, `revise_label`, `set_activity`, `withdraw_relation`. It copies
candidate keys, IDs, labels and support references from the context. It cannot submit a patch,
merge, split or create an alias, and it cannot invent meaning.

Code owns formation. `proposalIssue` simulates the whole ordered proposal before any write and
checks canonical membership, distinct support, parent and hierarchy, truth status (factual only),
identity uniqueness and duplicate effects. Apply repeats the check on freshly read authority.
Withdrawn content, a corrected map or a retracted encounter makes an in-flight proposal stale
even without a new observation. A proposal of at most 32 operations and 60 KiB is accepted.

Labels are neutral and the model does not choose them. A place is only ever called by its catalogue name (D-478): a candidate's
only label is the name, never the catalogue's one-line meaning, and a `revise_label` is accepted only when it sets that name
(`canonicalLabel`, otherwise `label_authority`). A stored
place whose label is not its name (one that took the meaning before D-478) is corrected by the rules: `requiredChanges`
includes a `revise_label` back to the name (`labelCorrections`), citing the place's own support, so it applies with a model
call or without one, and nothing is due once the name is right. It covers the neighbour places a run reads beside its topics (`contextOnly`) as well, because their support is real; only activity skips them. The quiet sweep does the same for places no run is reading: a place whose label is not its name is scheduled due now (`placeSchedules`), and the settle applies `placeChanges` (names, then activity) with no model and no run. The operator's `geography correct-names` makes the places stored before D-478 due at once (`adapters/mark-names-due.ts`), so they are put right within the sweep's passes and not at each person's next reading. A place needing both a name and an activity change gets the
name first and the activity on the next run. Stored places keep a `labels` list they were written with, and its second entry is
ignored. A place that went quiet keeps its ID, label and origin.

Beside the operations, the model may name the groups of stars the context asks about (`groupNames`, D-446). These are the
only free-text names it writes. They are never operations, and code checks each one at settle (see Superclusters and clusters).

## Dust cues

`ReadOwnEmerging` (`POST /v1/universe/emerging/read`, contract `universe-emerging.v1`) lists one
opaque cue for each catalogue system that Personal Context holds a qualified unit for and that is
not established, at most `EMERGING_LIMITS.dust` (16), the first by system ID, so a reader who is gathering
toward more systems sees the same cues on every read and never an error. A cue has no label, topic or count. Its ID is derived from the universe, epoch and
system, so it is stable between reads and names nothing. It reads the places' outline and Personal Context's
qualified counts (`READ_TOPIC_UNITS`), never the whole snapshot (#1069). The read never enqueues anything. A
selective Clear removes the evidence and so the cue. Map visits and suggestions never create one.

## Place concepts (D-214)

`ReadOwnPlaceConcepts` (`POST /v1/universe/places/concepts/read`, contract `universe-place-concepts.v1`) lists the
catalogue topic of each established factual planet of the caller's universe, with the geography revisions it was read
against. It exists so the Universe can set a landmark a person has, which `play` keeps against a topic, on that topic's
planet (D-084, D-089); no new one is given (D-536). A topic is a public catalogue id, so the answer adds nothing personal beyond which planets exist,
which the snapshot already says. It is a read of the same stored places, cut down to the fields it uses
(`GeographyStore.outline`: no routes or aliases; no write, no cartography request, no model); it
holds nothing from play and `play` never imports this module (D-180). _Implemented; runtime-verified on dev (2 Nov, fidelity-v3: the waiting landmark names its planet and stands on it once formed) and locally
(`tests/integration/modules/play.test.ts`)._

## Superclusters and clusters (#871, D-446)

Code groups a person's stars, once; the Cartographer's model only names the groups. _Implemented; integration tests on
PostgreSQL (`place-groups.test.ts`); planned for runtime verification on dev._

- **Grouping** (`domain/groups.ts`, pure). In the order the person's stars formed, a star joins the cluster whose stars are
  closest to it on average (the catalogue's closeness scores, `Catalogue.closeness`, set once per pair of stars, Content README),
  when that mean is at least `GROUPING.clusterCloseness` (0.5). Otherwise it founds a cluster, which joins the supercluster
  whose stars are closest to that star on average, when at least `GROUPING.superclusterCloseness` (0.28), or founds one. Ties go
  to the older group; an unscored pair counts 0; means are compared in whole thousandths. Release 1's six stars group the same
  way in every order they can form. A star never changes cluster and a cluster never changes supercluster. A
  group's key is its level and its founding star's system (`cluster:earth`); its id is an HMAC of the place secret and the key.
- **When** (`application/groups.ts`). The transaction that settles a run (`settleRun`, `settleUnadmitted`) groups every star
  no group holds, after the apply: a star formed by the run is grouped with it, and a star that formed before grouping existed
  is grouped on the person's next run, or at once by the operator's backfill (below). The quiet settle never groups. Grouping
  never refuses, so it never holds a place back.
- **Names.** At claim, `prepareNaming` freezes into the context (`naming`, not part of the facts) the groups the run's stars
  would form or join, at most 16: each with its stars' names, its planets' names (at most 12) and its current name. They go to
  the model as `groups` items, last, so a context without them asks exactly what it asked before. The model answers
  `groupNames` beside `operations` (never an operation, never in a delta). A name is used only for the very group the run asked
  about, with the same stars, and only when `groupNameIssue` accepts it: 2 to 32 characters, at most four words, plain
  letters, no digits, no word that states an amount or mastery, and not another group's or any star's name. Otherwise a new
  group takes its first star's name (`name_source = first_star`) and an older group keeps its own. A name changes only when its
  group gains a star.
- **A refused name gets the one repair** (D-447). The role's own check (`groupNamesFault` in `application/role.ts`) refuses
  a key the run did not ask about, a key named twice, and a name `groupNameIssue` refuses, so the model is asked once more
  with a plain hint (`group_key`, `group_name`). That costs a second model call. If the repaired answer is still refused, the
  whole answer is: the rules apply alone, the places still form, the model's own label and route additions in that answer
  are lost, and the groups take the names above. The settle checks every name again against all of the person's groups.
- **The model call.** A reading-triggered run with no place due asks the model when a star waits for its groups (once per
  person after this release, then only when a star forms). The dry run reports it (`groupsToName`).
- **The read.** `ReadOwnPlaceGroups` (`POST /v1/universe/places/groups/read`, contract `universe-place-groups.v1`): the
  superclusters, the clusters with their supercluster, and each grouped star's system id with its cluster, each list in the
  order it formed. Read-only. A friend's universe has none: the visit carries no groups.

## Galaxies (#975, D-492)

A subject (a system) becomes a **galaxy** for one person once their planets under it reach a number. Plain code decides it, from the
catalogue release the run pinned and the person's own planets; no model is asked and none can propose it.

- **The rule** (`domain/galaxy.ts`, pure, version `galaxy-rule.v1`). A subject's servable topics are those the catalogue marks
  `servable` (Content README, D-419); a retired topic never counts, and neither does a topic still waiting for released supply. N,
  the planets the person must have formed under the subject, is the servable topics less one, clamped to 3 to 6; a subject with
  fewer than 4 servable topics never becomes a galaxy by the rule. So 4 servable topics give 3, 5 give 4, 7 or more give 6.
- **The catalogue's policy** may override it: `galaxy_planets` on the system's revision (`Catalogue.galaxyBasis`, Content README). Null
  leaves it to the rule, 0 is never, 1 to 12 is that fixed N, which skips the four-topic minimum. It is not part of the `policy` a
  run freezes, so setting it changes no context.
- **Where it is written** (`application/galaxies.ts`, called by `applyProposal`). In the apply transaction, after the delta's places,
  for each of the person's systems: the stored planets under it are counted over the whole universe (`store.systemPlanets`, one
  query, not the subset the evaluation read, which can be partial), N is worked out from the pinned release, and a galaxy row is
  inserted when the count has reached N and none exists (`store.galaxies`, one query; `store.saveGalaxies`). The planets of a topic a
  release has since retired still count: places are never removed. Nothing else is written: no place row, id, group or payload.
- **Every structural delta, not only one that forms a planet.** It runs when an applied delta changes structure (its
  `structureRevision` moves), not when a delta only sets activity: inactivity changes activity only (AGENTS.md), so an
  activity-only delta never writes a galaxy. So a lowered N, or one set for the first time, takes effect at the person's next
  structural delta, not at once; a raised N promotes no one new and takes no one's galaxy away.
- **The client must re-read groups when a planet forms**, not only when a system forms: a galaxy is written with a planet (the
  delta that brings the count to N), and a read made before it does not list it. The client does not do this yet (`readWanted`
  reads when the set of systems changes); that is left for the slice that draws galaxies.
- **The fact** (`geography.galaxies`, migration 0137). One row per person per subject: the subject's system, `formed_at`, the
  Geography `revision` it was written in, `rule_version`, `planets_required` (the N in force) and `planets_at_formation`. A trigger
  refuses every update, so the row is written once and never undone; nothing but erasure deletes it. A later N, a retired topic or a
  person who stops reading does not touch it.
- **The read.** `universe-place-groups.v2` (a read that asks for it) adds `galaxies: [{ systemId, formedAt }]`, in the order they
  formed (`application/place-groups.ts`). A read that names no version still gets v1, unchanged.
- **Read by Scenes** (`READ_OWN_GALAXIES`, `application/galaxies.ts`, #982, D-493). A module that already holds the personal scope
  can list the person's own galaxies (`systemId`, `formedAt`) without the groups read: Scenes uses it so that a claim of "the moment" is
  valid only for a galaxy the person has. An inactive owner is `refused`. It writes nothing.
- **A friend never sees one.** The visit contract (`VisitorSystem`) is unchanged and Social draws the visit copy from the owner's
  places only.
- **Erasure and export.** Erased with the universe and on Clear, before the places it names. The export lists the subject's name
  and when it formed.
- _Implemented; unit tests in `domain/galaxy.test.ts`, `application/galaxies.test.ts` and `application/catalogue.test.ts`, real
  PostgreSQL in `galaxies.test.ts` (integration), and the simulation lab's I7 with the `galaxy-reader` persona. Not drawn yet._

## A system's topic (#697, D-403)

`ReadOwnSystemTopic` (`READ_OWN_SYSTEM_TOPIC`) names the catalogue topic of one of the caller's own established factual
systems, read by id under the existing personal root, so Experience can list that system's Reels and Scrolls before it has
a planet. A foreign, unknown, hypothetical or non-system id answers `not_on_map` alike. A stored row that no longer matches
the catalogue or the map answers `temporarily_unavailable`, never a guessed topic. It writes nothing. _Implemented; unit
tests in `application/system-topic.test.ts`._

## The Scrolls read under a facet (#977, D-491)

`ReadOwnFacetScrolls` (`READ_OWN_FACET_SCROLLS`, `POST /v1/universe/region/scrolls/read`, contract `universe-facet-scrolls.v1`) is
the one read a galaxy needs that nothing stored: when a subject becomes a galaxy for a person, each facet is a planet and each Scroll
they read under it is a region, so the client asks, for one of the person's own regions, which Scrolls they read under its facet.

- **Authority.** The caller's current personal scope and an active owner, own Universe only. The region is found by id among this
  person's own places (`placesById`, universe and epoch on every predicate), and its planet by the key it names. Another person's
  id, a place that is not a region, a hypothetical region, an id nothing holds, and a region whose planet or facet the catalogue no
  longer holds all answer `region_not_found` (`NOT_FOUND`): nothing says whether another person's place exists. A friend's visit
  never has it; `sharing.ts` carries nothing of it.
- **What it reads, in one personal transaction.** (1) The region and its planet, which give the topic and the facet. (2) From
  Personal Context, the units read under the facet in the order they were first read (`READ_FACET_FIRST_READS`, an index of
  candidates). (3) The same trusted read formation uses (`READ_TRUSTED_COVERAGE`), which checks Evidence and Content under the
  root: only a unit it proves, under a meaning the catalogue still accepts, is read (`domain/facet-scrolls.ts`). (4) From Content, the
  released Scrolls of that facet (`READ_RELEASED_FACET_SCROLLS`), handed only the proved units.
- **What it answers.** The first 24 Scrolls the person read, in the order they first read them (a re-read never moves one), each as
  the Scroll route's `assetId` and a title; and `more`, true when the library has at least one released Scroll of the facet the person
  has not read. A released Scroll is an admitted asset whose current revision has active coverage binding the facet: one held for an
  operator's read or withdrawn is never listed and never makes `more`. A unit read as a Reel counts as read, as it does for formation,
  and is shown by its released Scroll. When more than 24 were read, the earliest 24 are listed and `more` is not raised for the rest:
  it speaks of Scrolls not read.
- **Unread land stays hidden (D-078, the owner's Q10).** Content is given the units read, so the unread Scrolls never leave it: it
  returns the read ones and a yes or no. Nothing in the answer names or counts an unread Scroll, and the schema is strict, so
  none can be added without a contract change.
- **A gap is not an empty facet.** If the proof cannot be made (Content or Evidence moved while it was read, or the proof is too
  wide), the answer is `status: 'unavailable'`; a read that observed nothing is an empty list. Retry is safe.
- **Effects.** None. No run wakes, no exposure, evidence, demand or model call is made, and no revision moves.

_Implemented; unit tests in `domain/facet-scrolls.test.ts` and `application/facet-scrolls.test.ts`; on PostgreSQL in
`facet-scrolls.test.ts` (integration)._

## Public entry points and dependencies

`public.ts` exports the use cases and queues. Other modules reach Geography only through it.

| Entry point                                       | Purpose                                                                                                                                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEOGRAPHY_MATERIAL_CHANGE`                       | Evidence/Personal Context hook: records a desired revision and the run                                                                                                                                    |
| `REQUEST_CARTOGRAPHY`                             | Backend-only explicit request or resume of the same business run                                                                                                                                          |
| `RUN_CARTOGRAPHER`, `PUBLISH_GEOGRAPHY_DELTA`     | Worker consumers                                                                                                                                                                                          |
| `READ_OWN_GEOGRAPHY`, `READ_OWN_DELTAS`           | Snapshot and catch-up reads                                                                                                                                                                               |
| `READ_OWN_EMERGING`                               | Dust cues                                                                                                                                                                                                 |
| `READ_OWN_PLACE_GROUPS`                           | The person's superclusters and clusters (#871), and with version 2 their galaxies (#975)                                                                                                                                                            |
| `READ_OWN_FACET_SCROLLS`                          | The Scrolls the person read under one of their regions' facet, and whether more are released (#977)                                                                                                       |
| `READ_GEOGRAPHY_SCENE_INPUT`, `GEOGRAPHY_APPLIED` | Scenes' input and the same-transaction hook; Social reads the same input to draw the list a friend may visit (D-047), and Rooms to place a room's station beside a system of the caller's own map (D-051) |
| `READ_GEOGRAPHY_CHANGED_SYSTEMS`                  | The systems with a place or route stamped after a revision: what a Scenes projection looks at again (D-417)                                                                                              |
| `READ_OWN_REGION_CONSTRAINT`                      | Exact region authority for region encounters (U04)                                                                                                                                                        |
| `SWEEP_QUIET`, `SETTLE_QUIET`                     | Worker consumers of the quiet sweep and its per-universe settle (D-104)                                                                                                                                   |
| `BACKFILL_GROUPS`                                 | Worker consumer of the operator's backfill of groups for stars that formed before grouping existed (#871)                                                                                                 |

Dependencies point inward: `adapters/` (Postgres, Nest wiring) use `application/` (run, apply,
context, reads), which uses `domain/` (policy, formation, emerging). Geography reads Personal
Context, Content's concept catalogue and released Scrolls, and Identity through their `public.ts`.

## Configuration

`KS_CARTOGRAPHER_ENABLED=1` on the worker switches the role on (default 0). It is the only switch,
and it also governs the quiet sweep: with it off, nothing is handed over and no settle changes a place.
Spend is bounded by the shared reasoning budgets and by the role's failure brake: five failed runs
per UTC day stop its model calls, and the rules still form places. Runs are paced 30 seconds apart
(`RUN_INTERVAL_MS` in `domain/pacing.ts`). The role is a background role (D-058): it also stops at
its share of the global and the person's daily budgets (`KS_REASONING_BACKGROUND_SHARE_PERCENT`, default 50),
so a person who only reads keeps the rest of their allowance for what they ask for, and the rules still
form places. The worker also needs `KS_REASONING_PROVIDER=minimax` and `MINIMAX_API_KEY`. With the switch off, a claimed run is
released as `insufficient/disabled` without a model call and the person's cartography is not
stranded: reading after the switch is on starts a new run. A run that older code parked as
`blocked` with outcome `disabled` or `provider_unavailable` restarts on the next material change.

## Tables, jobs, notices

| Store | Purpose |
|---|---|
| `geography.state` | One row per universe and epoch: revisions (`revision`, `structureRevision`, `activityRevision`), desired and material revision, active run, published checkpoint, `next_run_not_before` (the pacing time), `place_secret` (the HMAC key of derived place and route ids, D-416). `next_quiet_at` is no longer used |
| `geography.runs` | The business run: header, frozen private context (at most 512 KiB), proposal, outcome |
| `geography.objects` | Places with stable semantic key and UUID, support references (at most 20 cited), retained structure, `last_support_at` and `quiet_check_at` (per-place quiet time, D-416) |
| `geography.relations` | Routes and retained aliases, withdrawn rows stay |
| `geography.deltas` | Immutable applied changes with their input hash and the run that made them (none for a quiet settle) |
| `geography.place_groups` | A person's superclusters and clusters: key, level, a cluster's supercluster, the order formed, name and where the name came from (#871). Only the name may change |
| `geography.group_members` | Each grouped star's cluster and the order it joined, set once (#871) |
| `geography.galaxies` | A subject that became a galaxy for the person: the rule version, the number in force and the planets held, written once and never updated (#975) |

Jobs: `geography.cartograph` (20 minute expiry, three retries with 30 s backoff, concurrency 1) and
`geography.publish-delta` (3 minute expiry, three retries with 10 s backoff). Both keep 7 days queued
and 2 days settled, with a dead letter. `geography.sweep-quiet` (cron every 15 minutes, no payload) and
`geography.settle-quiet` (5 minute expiry, three retries with 30 s backoff, one universe and its
recording generation per job, dead letter) belong to the quiet sweep. Payloads hold IDs only. pg-boss is the only outbox. The
publish job sends the disposable scope notice for a delta that is already committed; durable reads
recover anything the notice missed.

## Lock order

Personal root, then the owned Geography, Personal Context and Evidence rows, then sorted Content
asset and head SHARE locks, then the harness closure. Geography never takes another person's root.
The quiet settle takes the same order. The sweep takes no personal root: it locks only the place rows
it hands over, skipping any another transaction holds.

## Reads

Reads are read-only. They never wake a role, call a model or write. `ReadOwnGeography` pages at
most 100 objects and checks hierarchy and cursors against the current revision (an old cursor
answers `snapshot_expired`). `ReadOwnDeltas` returns at most ten contiguous deltas, or
`snapshot_required` on a gap. An empty snapshot means no established places, not no reading.
`loading` and `lagging` need a real queued or prepared run.

Two protocols share the use case, chosen by the request's `version`:

- **Without `version`** (a client that predates the sky): the whole-map read it always was. It loads
  the whole view, returns every route and alias of the selection on every page, and answers
  `unavailable` with `limit` past 1000 places, past 1000 routes and aliases, or past 100 routes in
  the selection. Nothing about it changed.
- **`geography-read.v2`** (D-417): a read of a map at scale that never loads the whole map
  (`application/read-map.ts`, bounded SQL in `adapters/postgres-store.ts`) and that no size of map
  makes fail. The universe selection pages the places alone: in id order after the cursor, `limit`
  per page, with no routes and no aliases. A system selection reads that system (its star, planets,
  regions, the routes between its planets and their aliases) and returns each route and alias on the
  page that holds its `fromObjectId`. A page ends early rather than hold more than 100 routes or 100
  aliases, so a system with 153 routes among 18 planets is read in a few pages with every route once;
  one place that alone owns more than 100 is `limit`. The status logic (`empty`, `loading`,
  `lagging`, `snapshot_expired`, `selection_not_found`) is the same.

## Failure and recovery

- A claim lasts 1150 seconds. A delayed wake bound to that exact claim recovers a crashed handler.
- Queue delivery, business run and external attempt are separate records. Every paid attempt
  consults the attempt ledger. An unknown outcome is never resent.
- A reset, Clear or suspended account fences late work. Late completion is refused and erased.
- Pause recording revokes in-flight runs: a header-only retirement wake retires revoked metadata,
  never starts a successor on its own, and never adopts a legacy header. Committed deltas stay
  readable while paused.
- A missing provider refuses before any model attempt exists. With nothing retained, the rules are
  applied or the run is released as `insufficient/provider_unavailable`; reading never strands.
  An unknown attempt is the only state that holds a run for an operator.
- A run claimed before a deploy that changed the model-facing context (D-052 added the `due` items) or the role's version
  (D-446: `cartographer3`, D-478: `cartographer4`, which the model-facing hash names) no longer hashes the way it was recorded and could never send. The next claim retires it
  (`stale/context_changed`) when accounting shows no live attempt, and starts a successor. A run with
  an attempt in flight is left to the ledger's recovery.

## Limits and degradation

- **One run reads what changed.** At most 16 dirty topics, 3 keys of each facet, and up to 8 neighbours of a system with one key of
  each facet (`domain/evaluation.ts`, one place for every number). A run's context is typically tens of kilobytes; a first run over
  a reader whose every topic is dirty (the operator reconciliation, an explicit request) takes the topics in paced batches. On a
  disposable database a reader with 2,184 support keys over 240 topics (872 places) formed in 30 paced runs, the largest frozen
  context 302,487 bytes (the neighbour reads of four unformed systems in one batch), and one new reading in a formed topic read
  that topic's 9 keys and froze 17,418 bytes (D-416). Past 500,000 bytes a run takes fewer topics. A facet whose newest keys are
  withdrawn costs one more page of 3 keys per page it needs, at most 16 pages.
- **Trusted read.** Probes are read in batches of 100; a batch that reaches the trusted read's own bound (candidate rows, assets,
  128 KiB of output) is split and read as two. The read returns one witness per support key, the newest valid one, so one
  re-read Scroll can never exceed the read's output (Personal Context README). If all eight candidate exposures of a key are
  invalid it has no witness that read.
- **Withdrawn keys.** The newest 3 keys of a facet are probed, and a facet that then holds fewer than 3 trusted keys while its
  last page was full is read a page further (`READ_COVERAGE_INPUTS` `page` and `onlyFacets`), until it holds 3 or has no key left,
  up to `EVALUATION.maxKeyPages` (16) pages. A withdrawn newest key therefore never hides an older trusted one, and what a run
  evaluates equals what the whole catalogue holds (PR #723). Only a facet with more than 48 untrusted keys, all newer than its trusted
  ones, keeps an older trusted key unread until it is the newest. The same paging serves the neighbours (one key a page).
- **Topics that cannot be settled.** A topic whose keys were probed with nothing trusted (`evaluated.untrusted`), and the topics of a
  refused apply or a refused claim (`coverage_authority_changed`, `coverage_limit`, `context_too_large`, `source_changed`,
  `revision_changed`, `limit`), are not cleared: the dirty row waits out a backoff (a minute, doubling to an hour; new evidence
  ends it), and the continuation run (`continueCartography`) is woken when the earliest backoff ends, while any dirty row remains.
  A topic that stays untrusted is let go after `EVALUATION.untrustedAttempts` (8) tries, about two hours; a coverage readmission
  (`content readmit-coverage` marks the topics holding the units whose head it appended, `geography reconcile-coverage --unit`) brings
  it back. A refusal that is terminal (the scope is gone, the delta key was reused) leaves the rows alone.
- **A formed system or star with no stored last support** (formed before places stored one, or with no support at all) has nothing to
  carry, so a run that touches a topic under it also reads the topics beside it, as when support is lowered; a partial reading never
  judges it older than what is beside it. A carried last support is never a support to cite: with nothing read under a place it keeps
  its activity, so a quiet settle never proposes a change with no support behind it (PR #723).
- **A system's last support** is exact when reading changes a topic (the new reading is the newest) and when support is lowered
  (the topics beside it are read). It can be older than the truth only when more than 8 other topics of the system hold the newer
  support and none is among the most recent 8.
- **Routes** join planets evaluated or read in the same run: a route to a planet formed earlier is offered when the new planet is
  due (its neighbours are read), not afterwards. A system with more than 8 supported neighbours offers the 8 most recent.
- **Structure.** More than 1000 places or 1000 routes and aliases in one universe settle as `structure_limit` (formation keeps this
  bound). They are counted by index, not loaded. Reads and Scenes no longer depend on that ceiling (D-417): the scene input, the
  changed-systems read and `geography-read.v2` are bounded by what they name, and the Scenes projection was measured on 5520 places
  written directly (Scenes README).
- **Model packaging.** A model request holds at most 64 context items. That limit is checked only when
  a model is called; a run that applies the rules alone is never stopped by it. When a context does not
  fit one request the model is skipped and the rules apply what is due (`applied_by_rules_context_limit`,
  told apart from an ordinary `applied_by_rules`); a run with nothing due ends `context_limit`.
- **One delta.** A run applies at most 32 operations. Anything still due keeps the evaluated topics dirty and the next run, paced,
  applies it.
- **Model and cost.** A run makes a model call only when the rules entitle a place, or on an explicit
  request, so calls follow formation events and not encounters. A call costs about 10,000
  tokens and the first answer validates (the repair is the exception). Runs are paced 30 seconds
  apart. The shared reasoning budgets (60 requests and 600,000 tokens per person per UTC day) and the
  failure brake bound spend; a refused call applies the rules and closes its ledger run.

## Operator: grouping existing stars at once (#871, D-446)

A person whose stars formed before grouping existed is grouped on their next Cartographer run, which needs new reading. So that
the Universe has its supercluster and cluster stops for everyone at once, `geography backfill-groups [--dry-run] [--limit <1-1000>]`
(worker operator command, `apps/worker/src/geography-operator.ts`) groups every person's existing stars by the same code.
It sends one `geography.backfill-groups` job (`{v: 1, universeId, privacyEpoch}`) for each universe that has a star no group holds
(`adapters/send-backfill-groups.ts`: the store's own definition of a star, `hasUngroupedStars`), oldest universe id first, at most
`--limit` (default 100) per run, and prints one JSON line `{command, dryRun, found, queued, more}`; run it again while it says
`"more":true`, once the worker has run the jobs it sent (a `--dry-run` whose `found` has fallen says so): run again too soon,
it finds the same first universes and sends their jobs twice, which group nothing the second time. The job (`application/backfill-groups.ts`) enters the person's scope as a system actor, skips unless the owner is
active and a star waits, reads the current catalogue release and calls `settleGroups` with no model and no names: each new group
takes its first star's name, `name_source` `first_star`, until it gains a star and a run's model names it, as for any group.
Nothing already grouped moves, the job advances no revision and sends no notice (the groups a run writes advance none either:
a Universe reads them when it opens), and a second job groups nothing. It calls no model, waits on no network and starts no run.
It names only ids and counts in its logs (`geography.groups_backfilled`, a count). It does not read `KS_CARTOGRAPHER_ENABLED`: the
switch governs the Cartographer's model runs and quiet settles, and an operator who runs this command asked for the grouping. Like the Cartographer's settle it writes
the groups of the stars the person has at that moment, so a star formed after it is grouped by the run that forms it.
Status: **implemented**, covered by `place-groups-backfill.test.ts` and `geography-operator.test.ts`.

## Operator: the reconciliation

`geography reconcile-coverage [--universe <uuid>] [--unit <explanationUnitId>]... [--dry-run]` (worker operator command, `apps/worker/src/geography-operator.ts`)
is the one-time pass for readers who read before dirty tracking existed: it marks every topic that has a support key dirty, for
one universe or for all, at the universe's current revision. It reads no support, calls no model and starts no run; the next runs
of those readers take the topics newest first, 16 at a time, paced. Running it twice marks nothing new. It prints counts only.
Status: **implemented**, covered by `incremental-formation.test.ts`.

## Dry run (#674, D-411)

`geography dry-run --universe <uuid>` (worker operator command, `application/dry-run.ts`) says what a Cartographer run would do
for one universe now, without doing it. It enters the personal scope the way a read does (the root lock), in a READ ONLY
transaction that always rolls back, freezes the context the run freezes (`prepareGeography`: the same dirty topics, trusted read
and facts, plus the topics of the places a quiet settle would look at by the clock) and applies the same pure rules
(`dueCreations`, `activityChanges`, `modelContextItems`). A universe with no place secret yet gets an unsaved one. No model is
called, no job is sent and no row changes. Its output is counts and codes only (`domain/dry-run.ts`, `shapeGeographyDryRun`).

`wouldRecord` is the status and outcome the run's row would hold, in **the codes a real run records**, not a second vocabulary: the
refusals above (`no_support_yet`, `no_trusted_support`, `coverage_limit`, `coverage_authority_changed`,
`structure_limit`, `context_too_large`), `disabled`, `no_changes`, `applied_by_rules` (activity alone) and
`applied_by_rules_context_limit` (places are due but the context does not fit one model request, so the rules apply them with no
call). Its `outcome` is `null` when a model call decides it (`applied`, `applied_with_rules` or `applied_by_rules`). `action` says what
would happen: `calls_model`, `applies_rules`, `stops`, `recording_paused`, `not_runnable` or `would_fail` (a `GEOGRAPHY_*` fault).
The rest are counts: places and routes, the topics evaluated, the keys probed, the witnesses the frozen context holds, the distinct supports, what is due by kind and how many one delta applies, the activity changes and the context's bytes. Never
a label, topic, unit or reference. Status: **implemented**; covered by `tests/integration/modules/geography-dry-run.test.ts`, which also
runs it through the worker's own wiring.

`geography.state`, runs, objects, deltas, personal revision and jobs are identical before and after; the report of a reader with
one unit equals what the run then records (`insufficient/no_changes`), a reader with nothing read equals `insufficient/no_support_yet`,
and a reader with places due names the same places the run forms.

## Erasure

Full erasure deletes group memberships, groups, deltas, relations, objects, state (and with it the place secret) and runs across all epochs, and the payloads of
the three universe-bearing queues (`cartograph`, `publish-delta`, `settle-quiet`) in every state. Scenes erases first. A selective Clear removes the same stores. Personal
Context erases the dirty set with its other tables. The dust read has no store of its own.

## Scenes boundary

`ReadGeographySceneInput` returns canonical meaning IDs, public objects, routes, aliases and the
current personal-root watermark, without supports, evidence, context or scores. With no selection it
reads the whole map (Social, Rooms and the older Scenes readers hold it all; it refuses with `limit`
past 1000 places or relations). Two selections read a map at scale (D-417): `head` lists nothing and
answers with the revisions, the watermark and `objectCount`; `systems` lists exactly the named
systems and the routes between their planets. Neither loads the rest of the map. They check the
hierarchy, kinds, truth status and the catalogue relation of system, planet and facet inside what
was read, and do not require a place's semantic key to be the one the catalogue derives: that is
fixed when a place is written, and is what makes the key unique.

`ReadGeographyChangedSystems` lists, in id order, the systems that hold a place whose
`objectRevision` or a route whose `relationRevision` is above a revision. It reads the places' own
stamps and no delta table, so it holds for a map no delta was written for. This relies on one
invariant of every writer: a place or route carries the revision of the commit that created or
changed it (creation, `revise_label`, `set_activity`, `connect_route`, `withdraw_relation`). A new
projection asks `since` the last revision it represented (0 for the first), and a delta that touches
one system names that one system. `GeographyApplied`
runs in the apply transaction: it enqueues one `scenes.project` job and records the U05 delivery
facts of the creations just committed, so the Universe client can show each formation once. A
creation delta without its delivery fact fails the whole transaction at commit.

## Verification

`scenes-scale.test.ts` (integration) reads a universe of 5520 synthetic places with `geography-read.v2`
page by page (no route on a universe page), reads a system with 153 routes in two pages with every
route once, and shows the version-less read refuse with `limit` as before. `checks` runs the pure rules and properties (`domain/*.test.ts`, `application/role.test.ts`) and
PostgreSQL integration suites:
`geography.test.ts` (authority, atomicity, replay, paging, erasure), `cartographer-formation.test.ts`
(dust, system, planet, unrelated topics, inactivity, Clear with row counts and the place secret and dirty set removed, model
failure, the failure brake, a role switched off, parked runs, refusals before admission, a conflicting proposal and a reader with
more than 100 covered pairs formed a bounded run at a time), `cartographer-churn.test.ts` (a burst of reading is one pending
run, a valid answer applies while more reading arrives, no model call without a place due, budget
refusal and a closed ledger run end the run) and
`recording-geography.test.ts` (original generation and wake ownership) and `quiet-sweep.test.ts`
(31 days without reading make every place quiet with the same ids, labels and origins; nothing handed
over when nothing is due; at most 32 places a settle; a new encounter wakes only what it supports; a run, a pause, the role switch
and an earlier epoch stand the settle aside; the settle waits for the root; queued settles are erased;
no ledger run is added). `domain/quiet.test.ts` covers the rule, the schedule and the carried last support. D-416 adds, in
`application/context.test.ts` (a context holds only the topics evaluated and their systems, neighbours read only when a system could
be created or its support was lowered, derived ids stable, secret and distinct per universe, each refusal named apart, fewer topics
when a context is too large), `application/incremental.test.ts` (**the differential test**: on random histories of reading and
withdrawn support, the real prepare and apply over the dirty set, a batch at a time, form exactly the places the whole catalogue forms,
with the same activity once time has passed; 3,000 runs passed before commit), `domain/formation.test.ts` (reading the newest keys of
each facet changes no place and no activity; a proof of at most 20 references stays accepted) and, on PostgreSQL,
`incremental-formation.test.ts` (reading during a run stays dirty and gets its own run; an explicit request and the reconciliation
mark topics; ids derive from the secret and the key; a reader with 2,184 support keys over 240 topics forms exactly what the rules
entitle in bounded runs, keeps a half-built planet unformed and forms it from its own next reading, and goes quiet 31 days on past a
hundred supports) and `personal-coverage.test.ts` (the dirty set's rules). Earlier #674 suites remain: `role.test.ts` (the packaging
limit throws only when asked), `emerging.test.ts` (dust stays within the cap), a reader with more than 1000 raw references on one key
still forms, and a context too large for one model request still forms by the rules with no model call.
`domain/dry-run.test.ts` and `geography-dry-run.test.ts` cover the dry run. Sources, maps and model
answers in tests are labelled CI fixtures. A local drive with a real sign-in, the release API and
worker, three Scrolls from the production path and a real MiniMax call showed dust, then a system
and star, then a planet (D-038). A timed local session (pg-boss consumers started as the worker
starts them, real MiniMax, six Scrolls read 8 seconds apart) made three runs and one model call,
which validated on the first answer; no ledger run was cancelled and the planet, system, star and
two regions formed (D-052).

## Related

Blueprint §8, §12, §13, §16. Decisions: D-409, D-416, D-491. Contracts: `packages/contracts/src/geography.ts`. Library plan:
`modules/content/domain/library/`. Scenes: `modules/scenes/README.md`.
