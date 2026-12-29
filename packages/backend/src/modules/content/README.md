# modules/content

Content owns the shared explanations people can open: immutable admitted asset revisions,
documents, source provenance, catalogue relationships, media and production. Experience asks it
for an exact readable revision. Supply and operator commands can request production; workers
call providers through the reasoning harness, validate the result and store it. Library release
has its own review gate. A stored candidate is not automatically public content.

`public.ts` only re-exports: each area's ports, tokens and types are in `public/`, and other modules
still import `public.ts` alone.

Start with [public.ts](public.ts), then [the library plan](domain/library/README.md) and
[production](production/README.md). Personal erasure removes personal ownership links through the
registry; it does not delete shared library content or forget a paid attempt whose result is unknown.
The sections below retain the coverage, media and spend recovery rules.

Run `pnpm --filter @knowscroll/backend exec vitest run src/modules/content` from the root.
Database, fake-provider and installed-process checks are in the
[integration suite](../../../../../tests/integration/README.md). Real provider calls require the
[provider budget rules](../../../../../docs/v2/engineering/contributing.md#providers-and-money).

## The formats of a Scroll (#1124, D-526, D-527, D-528)

A stored document is `scroll-document.v4` (paragraphs, one staging, questions) or one of the older v1, v2 and v3, which stay readable until
they are deleted. `adapters/stored-scroll.ts` is the one place that knows them all. Every place that treats them differently
switches on the format whole, so the compiler names a place that forgets one.

- **Compile and store.** `adapters/compiled-scroll.ts` seals and checks a v4 with its evidence. Storing it also stores where the paragraphs of
  each earlier revision are told now (`domain/paragraph-map.ts`, `content.paragraph_maps`), or that they are told nowhere.
- **Serve.** Only an app that declares the format gets the document (`public/rendering.ts`). `offer-cover.ts` makes the cover, and
  `part-covers.ts` adds the other Parts of its series that can be opened.
- **Pictures of a made story** (`adapters/story-pictures.ts`). Beside the document, what the making said about its own pictures (for the review), and the
  picture its public link shows in other apps (D-533; `share-picture.ts` takes it, port `SHARE_PICTURES` reads it). `photographer.ts` is the one Chrome of both.
- **Release.** `adapters/finish-release.ts` gives the new revision its coverage and what comes before and after it, in the transaction of the
  release. The operator commands `admit-continuity` and `readmit-coverage` stay, for Scrolls released before.

## Library plan and the topic catalogue (#674, D-419)

The topic catalogue (`content-concepts.v1`) is **data in Postgres**: **systems**, **planets** (topics) and **facets** (kinds of angle), each a
node with a stable id that is never reused, a label, a meaning and a chain of immutable revisions. The library plan in TypeScript
([`domain/library/`](domain/library/README.md)) is its authoring source and the recipes the generator runs; what the code reads of
topics is the `Catalogue` port (`CATALOGUE`, `current()` and `release(n)`), never a constant. Prefixes, titles, discovery tags and personal
or model labels never establish membership. _Implemented; migration 0117 seeds release 1 exactly as the plan was._

- **Releases.** A release is one numbered, append-only step. The catalogue of release N is every node and revision introduced up to N, so
  what a Geography run pinned reads the same for ever. A release's digest is the SHA-256 of the meanings in the first catalogue's
  shape (so release 1's is the digest every earlier mapping recorded as `catalogueSha256`); it also covers topics not yet servable and
  nodes that retired, and only when there are any. The pointer (`content.concept_current`) only moves forward.
- **A question per subject and topic** (#976, D-490). A system or a topic may carry a **question**: one sentence of 8 to 120 characters that ends in "?",
  which a galaxy's black hole shows (a system's is its title, a topic's floats inside). It is a nullable `question` on the node's revision (migration 0136), read
  as `CatalogueConcept.question`; a node with none shows none, and a facet never has one (the release planner refuses it, `question_on_facet`, and a text
  that is not one short question, `question_shape`: `domain/catalogue/question.ts`). Setting or changing it is a new revision made by a release, like a new
  label; it is **outside the release digest** (the digest holds ids, parents and meanings, what a certificate was decided against; a question changes
  no meaning), so a release that only sets questions keeps the digest and touches no certificate. The owner approves each text. The plan in code carries
  the questions of the nodes it defines (`question` on a system or a topic); a plan that names none never takes away the catalogue's own (an operator's or a
  grown topic's). A plan that names one wins: the next sync puts the plan's text back over an operator's `set-question` on that node, so
  change a plan node's question in the plan. Nothing reads `question` yet.
- **Snapshots.** `CatalogueSnapshot` is one release, immutable and synchronous: `concept(id)`, `systems()`, `topics()`, `allTopics()`, `children(system)`,
  `slice(ids)`, `systemOf`, `meaning`, `meaningSha256`, `acceptsMeaning`, `label`, `sceneFamilyOf`, `hazeOf`, with formation thresholds on each node
  (defaults 2, 3 and 2). A use case reads one snapshot and everything from it, so a rule that looks twice never sees two releases. A lookup by id finds
  a node of any status, so what was stored for a retired node still resolves; the listings leave out retired nodes and topics that are not servable, and `slice(ids)`
  (what new formation reads) leaves out retired nodes too. `adapters/catalogue-store.ts` reads a release once per process
  (keyed by release and digest) and `makeCatalogue(db)` re-checks the pointer every few seconds without blocking a reader (a stale release is a valid
  catalogue), so a release made by one process is read by the others without a restart. It keeps every release it has read by number, so `release(n)` for one of
  those answers from memory with no query: a read inside a personal transaction never takes a second pool connection for one it has already read. Content's own adapters read the release through the transaction they are already in.
- **Admission is by code** (`domain/catalogue/release.ts`): an id has the plan's shape and sits under its parent, a parent exists and is of the right kind and
  live, a normalised id and a normalised label are unique across the whole catalogue for systems and for topics (and among the facets of one topic, since facets
  such as "Limits" repeat across topics), a meaning is 16 to 300 characters without an address or markup, a topic has two to sixteen facets
  in its own release, a node keeps its place, kind, silhouette and haze for ever, and a rewording is declared the same meaning only of the wording it replaces.
  Any refusal refuses the whole release. A facet is never retired alone, only with its topic. **A merge is refused** (`merge_unsupported`): sending a retired
  topic's readers, places, rooms and certificates to another topic is not built, so a topic is retired, never merged, and `merged_into` stays null. Triggers
  in the migration refuse a node or revision introduced at or below the release the pointer names, and a show or retirement in a release the pointer has passed.
- **Closeness between stars (#871).** How close two systems' subjects are is a score from 0 to 1 (`content.system_closeness`, migration 0127), set once
  per pair of systems and the same for everyone: Geography groups a person's stars by it. The authoring source is `SYSTEM_CLOSENESS` in
  [`domain/library/closeness.ts`](domain/library/closeness.ts); release 1 holds the fifteen pairs of today's six stars. A score is **outside the release's
  digest** (the digest stays what every mapping recorded) but **in the release**: each pair names the release that introduced it, `readCatalogueIn` reads the
  pairs introduced up to a release, and `CatalogueSnapshot.closeness(a, b)` answers the same either way round, or `undefined` when that release holds no score
  for the pair. It is read with the snapshot, once, on the pool, and answered from memory. A pair is never updated or deleted (triggers). **A new star brings its
  scores:** when `content catalogue sync` imports a plan that adds a system, the same transaction stores that system's pair with every other live system from
  `SYSTEM_CLOSENESS`, introduced in that release. A system with a missing pair is refused (`closeness_missing`), and so is an authored score that differs from the
  stored one (`closeness_changed`, as a changed haze is) or one outside 0 to 1 with three decimals (`closeness_score`); any refusal writes nothing, and a sync with
  nothing to add still checks the stored scores. A system added by another path (`appendRelease` without scores) has none until a release brings them.
  `closeness.test.ts` fails until every pair of the plan's systems has one score, so the pull request that adds a star adds its scores for review.
- **A subject's galaxy policy (#975, D-492).** A system's revision may carry `galaxy_planets` (`CatalogueConcept.galaxyPlanets`, migration 0137): how many of its
  planets a person must form for the subject to become their galaxy. `null` (the default of every system) leaves it to Geography's rule (the servable topics less one,
  from 3 to 6, never for a subject with fewer than 4 servable topics: `geography/domain/galaxy.ts`), `0` is never, and 1 to 12 is that fixed number. A release sets
  it through `planRelease`: a `revise` whose `NodeDraft` names `galaxyPlanets` makes a new revision (a revision that names none keeps the node's own, so rewording
  never resets it), and an `add` of a system may carry it. Only a system may (a trigger and the code's `galaxy_planets` refusal), as a whole number from 0 to 12. It is outside the release
  digest, and Geography keeps it out of the `policy` a run freezes, so setting it changes no context and no coverage mapping; the plan import does not
  carry it yet. Setting or lowering it promotes no one at once: a person's galaxy is written at their next Cartographer delta that changes structure, and a galaxy once written is never taken away.
- **A new topic waits for supply.** It is added not servable (not offered, matched, listed or made a room) until the library has released, coverage-mapped supply
  for it: at least three distinct explanations over two of its own facets by default (its own thresholds), counted from `content.region_bindings` of admitted
  Scrolls only (`readReleasedCoverage`), and only the bindings whose pinned meaning the catalogue still accepts (a facet whose meaning changed is not supplied by a Scroll mapped to the old one). `showServableTopics` makes such topics servable in a release of its own; the gap loop's scan runs it each pass, and
  `content catalogue sync` runs it too. Production and the gap loop work on topics that are not yet servable (`allTopics()`). A topic can also be added by growth
  (D-422, "Topic growth" below), in a release whose source is `growth`; it waits the same way.
- **A wording-only revision keeps certificates valid.** A revision lists the identities of the earlier wordings it only rephrases (`compatible_with`), so
  `acceptsMeaning` still accepts a certificate decided against them; a semantic change lists none and the binding is dropped from reads, never thrown on. New decisions
  pin the current wording (`meaningSha256`). A release that changes nothing a binding pins changes only the digest, which a read never compares, and re-admission
  treats it as no change (no new coverage head); so does a wording-only revision: a binding decided against an earlier wording the catalogue still accepts stands as it is, so
  `content readmit-coverage` appends no head and the certificates read against the head stay valid. Re-admission reads the catalogue once, so a release that lands while it runs cannot fail the publication.
- **Import.** `dist/operator.js content catalogue sync [--dry-run]` compares the plan with the current release (ids, labels, meanings, looks), adds what is new, revises what
  changed (a changed silhouette or haze is refused), reports what the plan no longer names (it retires nothing), splits a large plan into releases of at most 20,000
  nodes (never between a topic and its facets), and then makes servable the topics with supply. Running it twice makes one release.
  `content catalogue status` prints the release and counts. Output is counts and codes only.
  `content catalogue set-question --node <id> --question "<text>" [--dry-run]` (D-490) sets or changes one system's or topic's question by a release
  made by the operator (`setCatalogueQuestion`): it changes nothing else of the node, refuses a facet, an unknown id, a retired node and a text that
  fails the checks, makes no release when the node already has the question, and prints codes and release numbers, never the text. It takes the release lock
  before it reads the catalogue, so a label another release changed meanwhile is never reverted.
- **Prompts that listed the catalogue** (free-text match, the scope of a question asked from a Scroll) are shown a bounded, code-built shortlist
  (`shortlistTopics`: all servable topics while there are at most 24, otherwise the 24 whose label, meaning or facets share the most key words with the text) and the
  model's answer must be one of them. Where nothing shares a key word the free-text match makes no call and says no topic fits.

A coverage mapping records the catalogue digest (of the release) it was decided against, but reads do not compare it: the catalogue grows, and every
release changes it. Each binding pins its own facet meaning instead. When a read finds a binding whose facet has vanished or changed meaning (and no
revision declared the old wording the same), it leaves that binding out of the returned mapping (the facet is unmapped), and never throws. Target identity
and locators must still fit the immutable document, and a mismatch there is corrupt data and throws. Geography ignores supports whose meaning changed in
the same way. _Implemented._

After a semantic change, the operator runs `dist/operator.js content readmit-coverage [--dry-run]`. It decides coverage again for every published
generated Scroll revision through `admitRecipeCoverage` (and every Reel made from an approved script through `admitReelCoverage`), one short transaction each: an unchanged decision appends nothing, a changed one appends a corrected
head, and history is kept. It prints counts (`considered`, `appended`, `unchanged`, `skipped`). It uses shared content only (no provider, personal root or
network) and is refused outside the operator worlds. _Implemented; not yet run against dev._

_Implemented; real-PostgreSQL tests: `tests/integration/modules/catalogue-release.test.ts`._

## Scroll coverage

`0022_content_coverage` adds shared `coverage_revisions` (one immutable, <=32KiB mapping per
correction/retraction) and `coverage_heads` (one monotonic head per exact asset revision). Both use
the immutable asset-revision FK and exact indexed keys; neither contains a person, observation or
consumption result. History is retained; personal erasure leaves this shared content metadata.
No migration seeds or backfills coverage.

**Generated Scrolls: code decides coverage (D-033).** The private production hook
(`completeWriterPublication`) publishes the revision, attributes its planet and then calls
`admitRecipeCoverage`, all in the one production transaction. No person or model approves the
mapping, and no model call or network wait is involved. The rule `scroll-recipe-coverage.v1` binds
the recipe's declared facets to blocks of the stored document:

- Eligible blocks are top-level paragraphs, quotes and callouts whose claims are documented.
- The primary facet needs the first, middle and last eligible block, so skimming the opening never
  counts.
- A supporting facet, when the recipe declares one, needs the last two eligible blocks.
- Fewer than three eligible blocks, or a revision that is not an admissible factual Scroll, binds
  nothing. The Scroll still publishes and keeps its planet, stays unmapped, and the job's outcomes
  record `coverage_too_few_body_blocks` or `coverage_target_unavailable`.

**Coverage v2 (D-127), implemented, runtime-verified on real PostgreSQL with a labelled fixture.** A
`scroll-document.v2` has no paragraphs, so its rule is `scroll-recipe-coverage.v2` over its units
(reading facts v3, D-128): the eligible units are the **read stops** that cite at least one documented
claim, with the same first-middle-last and last-two shape and the same bar of three. **Calls bind
nothing** (play does not form places, D-063), and admission refuses a mapping that names one. The stored
mapping keeps the policy `scroll-static-coverage.v1` so region bindings still read it; its
`readingFactsVersion` is 3 and its review reference says `scroll-recipe-coverage.v2:<unit>`. The rule is
chosen by the revision's facts version, so v1 revisions are decided exactly as before, including by
`content readmit-coverage`.

**Coverage v3 (#761, D-431), implemented, runtime-verified on real PostgreSQL with the labelled fixtures.** A
`scroll-document.v3` is read by the beat (reading facts v4), so its rule is `scroll-recipe-coverage.v3`: the eligible
units are the **beats** that cite at least one documented or synthesis claim (quote beats included), first-middle-last for
the main facet, the last two for a supporting one, at least three. Sections are not units, so one essay still covers its
main facet and at most one supporting facet. The target (`adapters/coverage-target-v3.ts`) admits an authored editorial
Scroll as well as a model's. **No document v3 is served without its coverage** (decision G1): the editorial import stores
the revision, attributes its recipe's planet as its topic (`adapters/topic-attribution.ts`, shared with publication) and
admits its coverage in one transaction, or rolls back and refuses `coverage_missing`; the release command refuses a
document v3 revision that has no active head (`coverage_missing`). The writer exists (#783), so the policy release reads a model-written
document v3: it releases one when the v3 support check passes and it replaces no served v3 (`production/README.md`, "Producing a document v3 Scroll").

`lockCurrentCoverageAuthorities` is the recheck every apply path makes: each named authority must still be the current mapping
head, held under a `SHARE` lock until the transaction ends. `readCurrentCoverageAuthorities` (D-411) is the same recheck without
the locks, for the read-only dry runs: PostgreSQL refuses a row lock in a READ ONLY transaction, and a dry run applies nothing
they would protect. It must never run before a write.

The rule is structural, not semantic. It says which blocks a reader must have seen for a facet to
count, and cannot judge whether the prose teaches the facet. The recipe brief and the writer checks
govern that. The mapping's basis is stored as `scroll-recipe-coverage.v1:<explanation unit>`.
A failed coverage write rolls back the publication, the closure and the topic together, and the same
paid writer answer resumes without a resend. Correction appends a new head (A to B to A uses new
revisions); retraction appends a retained head. _Implemented; real-PostgreSQL CI fixture tests
cover it. Not yet exercised with a real provider._

The standalone `coverageAdmissionUseCase(db)` is a separate, default-deny seam for a command a
person has reviewed, such as an authored Scroll. Its approval list is empty and only CI fixtures use
it. Never supply its approval callback from a request, environment or model output. There is no
HTTP, admin or operator command for either path.

A command binds exact asset/revision, document/provenance SHA, explanation unit, factual framing
digest, derived reading-facts v2 digest, catalogue and meaning digests. It can map <=16 topic/facet
bindings, each an ALL-OF set of 1-8 existing top-level paragraph/quote/callout IDs. Nested children,
disclosure parents, headings, interactive states, Reel, hypothetical/perspective framing and fixture
production provenance are refused. Admitted immutable Scroll/document/provenance identities are
rechecked from storage; reading facts are derived through the existing Content compiler.
Mapped claim bindings must have documented/synthesis truth states; interpretation, disputed,
modelled, counterfactual, fictional or missing claims are unsupported in this initial policy.
Documents, provenance, discovery tags and access/withdrawal rules are not modified.

Admission takes the per-asset/revision advisory lock, then the asset SHARE lock, then the head
UPDATE lock. The standalone path opens its own short Content transaction. The generated path joins
the production transaction after the revision is stored. Expected head revision fences concurrent
corrections, and an identical decision replays without appending. Database triggers reject revision
update/delete and nonmonotonic/removed heads, with one exemption for the cleanup of the retired
document formats ("Removing the Scrolls of the retired formats", below). Failure rolls the whole transaction back. Admission
never takes a personal root or performs network/model waits.

`READ_ADMITTED_COVERAGE_MAPPING` reads one exact revision in an existing personal transaction and
returns mapped/unmapped/retracted/unavailable. An older revision is still exact historical content;
a withdrawn asset is unavailable. This read confers no opening permission and proves no reading.
`LOCK_CURRENT_COVERAGE_AUTHORITIES` accepts 1-100 unique exact expected heads (<=128KiB), normalizes
UUIDs and orders locks by canonical asset UUID/revision. Lock order is caller personal root -> all
asset SHARE locks -> head SHARE locks. It revalidates active heads, hashes and current admission;
false means the consumer must reject its proposal. SHARE locks remain until the caller transaction
ends, blocking head correction and asset withdrawal. No personal revision/effect is written.

Consumers: Evidence credits a binding only when a qualified reading saw every required block
(`observedBindings`), and Region candidates come from `content.region_bindings` (below). Neither
changes qualification policy. A Reel's coverage is its own (next section).

## Reel coverage (#674, slice 5.1, D-421)

Status: implemented, CI-tested against real PostgreSQL. Not yet run against dev. Migration 0116.

A Reel binds facets by the same kind of code rule, over what its script says. `reel-recipe-coverage.v1`
(`domain/reel-coverage.ts`, `application/admit-reel-coverage.ts`) runs in the Reel's publication transaction
(`postgresReelPublisher`), as `scroll-recipe-coverage.v1` runs in a Scroll's, with no model call and no network wait:

- A **segment** is one narration sentence of the approved script (one sentence is one shot, as the script check requires),
  numbered `s1`, `s2` ... This is rule v1, for every Reel made from a script; a cutroom-v2 Reel has rule v2, below. Cutroom reports no shot times, so a segment's media window is estimated from its share of the
  narration's words over the admitted duration: the windows tile the Reel from its first
  millisecond to its last. The cut is part of the rule's version. The estimate is why Evidence judges watching against a widened window.
- A segment is **eligible** when every claim it cites is listed in the script and rests on the twin Scroll at the revision the
  script names. The primary facet of the recipe needs the first, middle and last eligible segment, so watching the opening
  never counts; a supporting facet, when declared, needs the last two. Fewer than three eligible segments bind nothing: the
  Reel stays published, watchable and unmapped, and the publication result names the code (`coverage`).
- The mapping is `reel-static-coverage.v1`, in the same `coverage_revisions` and `coverage_heads` tables, for the Reel's
  asset revision. Its bindings name the segment ids (`requiredBlockIds`) and each segment's window (`requiredSpans`), so the
  observed coverage can be judged from the mapping alone. Its framing is factual, the digest a factual Scroll's is, and the
  reading facts it binds are the Reel's stored duration facts.
- The Reel's target is read from the stored document, provenance (`reel-provenance.v1` with its `brief`) and facts, and
  from the twin Scroll revision, which must exist, be served under the same rules as the Reel, **be the Scroll's current
  revision**, share its explanation unit and be factual. A fixture Reel, a Reel whose provenance has no script (the three
  imported before scripts carried claims), and a Reel whose twin is withdrawn, still held at the review gate, or has been
  corrected since (a newer revision) have no target and no coverage: they stop crediting readers the moment that
  happens, and `readmit-coverage` finds no target and appends nothing.
- A segment is truth-supported only when every claim of the twin's provenance is documented or a synthesis, the truth
  states the Scroll rule accepts. A Reel's claims are named locally (`c1`) and rest on the twin revision as a whole, so
  which twin claims a segment depends on cannot be told, and a twin with an interpretation, a disputed, modelled,
  counterfactual or fictional claim leaves every segment unsupported.
- **Rule `reel-recipe-coverage.v2`** (D-471, #910) is for a Reel cutroom-v2 made (`reel-provenance.v2`, parsed in
  `domain/cutroom-v2/provenance.ts`), beside v1, which is unchanged. A segment is one **shot**, `s<n>`, with the real times
  the engine reports (`start_s`, `end_s`, in seconds, converted to milliseconds): the first starts at 0, each starts where the one before ended and
  the last ends at the Reel's duration, so the segments tile it. Shots that are misnumbered or leave a segment no time give no target.
  A segment is **eligible** claim by claim: it cites at least one fact and every fact it cites is a claim of the twin
  Scroll (at the revision the Reel rests on, current and served as for v1) that is documented or a synthesis and not a
  fact the engine derived. An interpretation elsewhere in the twin no longer takes every segment out. Binding is as for v1 (first,
  middle, last for the primary facet, the last two for the supporting facet, at least three eligible segments). The mapping stays
  `reel-static-coverage.v1` and Evidence stays `reel-segment-seen.v1`; the head's `semanticReviewReference` names the rule.
  A **research Reel** (`research: true`, its own unit, D-465) gets `not_admitted: research_reel`, and a fixture Reel
  (test material) none. `coverage-target-reel.ts` picks the rule by the provenance version; `readmit-coverage` handles both.
- A re-cut is another asset revision. It has its own head and windows; the earlier revision's readings keep proving what
  they proved, as for a Scroll revision.
- A Reel never joins a region by its own coverage. The mapping's policy differs from a Scroll's, the derived region lookup
  keeps only the Scroll policy, and migration 0116 makes a revision of coverage whose policy does not match the kind of its
  asset a data error. A Reel reaches a region only as the twin of a Scroll (D-404, below).
- The standalone reviewed-command path cannot map a Reel (`CONTENT_COVERAGE_REEL_REQUIRES_RECIPE`); it can retract a
  Reel's head.

`content readmit-coverage` decides every Reel that has a script again, with the recipe its provenance names, and
counts it with the Scrolls; a Reel whose recipe is no longer in the plan is skipped as `no_recipe`. A head an operator
retracted stays retracted while the decision is what it was (a new catalogue digest alone is not a new decision) and is
counted as skipped (`retracted`); only a different reading, such as another script or facet, appends a head after it. It names the units it
changed so their readers are judged again.

A region also offers each covering Scroll's current Reel twin (#709, D-404): the admitted Reel sharing the Scroll
revision's explanation unit, under the Scroll's own coverage. `readRegionEncounterCandidates` lists the Scroll, then its
twin when the client can play it, and finds an expected Reel through the Scroll it is the twin of.
`lockRegionEncounterCandidates` locks each shared coverage once and rechecks the twin under lock. A Reel never gains a
binding or a facet of its own; a Reel with no Scroll twin is not in any region.

Verification is labelled CI fixture: unit tests for the rule, in-memory admission and the library
plan; real PostgreSQL tests for publication, the consumers' reads, rollback, append-only history,
concurrency/SHARE-lock, correction/retraction and stale or forged inputs. Automated suites run in
GitHub Actions; no real provider has produced a Scroll through this path yet.

Shared, immutable content: assets, their admitted revisions, and the internal provenance each
revision rests on. **Content is not personal data**: no table here has a `universe_id` or an account
column, none is in the erasure registry (clearing a universe, a privacy reset or deleting an account
leaves it), and nothing here records who read what.

## Tables

| Table                                                   | Migration                                        | Holds                                                                                                                                                                                                                                                                             | Erasure                    |
| ------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `content.assets`                                        | `0003_content_assets`, status `held` in `0072`   | Asset identity, `kind` (`reel`/`scroll`), `status` (`admitted`/`held`/`withdrawn`) and the **current** revision. `held`: no revision has been served yet, because the first one waits at the review gate (D-138)                                                                  | None: shared content       |
| `content.asset_revisions`                               | `0010_content_asset_revisions`                   | One immutable row per admitted revision: `provenance_kind` (`authored_editorial` · `generated` · `cutroom_import`, D-005), the consumer document (`document_version`, `document`, `document_sha256`), `explanation_unit_id`, `language`, `title`, and the derived `reading_facts` | None: shared content       |
| `content.asset_provenance`                              | `0010_content_asset_revisions`                   | The internal provenance of a revision (claims, sources, bindings, checks, production record). Written by admission, **read by no API route**: the consumer document and its provenance are separate tables, so no read of the document can return them                            | None: shared content       |
| `content.scroll_production_runs`                        | `0015_scroll_production`, key shape `0045`       | Private nonpersonal recipe-key/version jobs, frozen research/passages, accepted claims, code-only outcomes, draft and publication pointer; no consumer read port                                                                                                                  | None: shared public supply |
| `content.recipes`                                       | `0111_content_recipes`                           | Recipes stored in the database (D-412): key (`gen-…` for a proposal), origin (`code` / `proposal`), status (`checked` / `queued` / `produced` / `retired`), title, planet, facet, optional supporting facet, asset id and explanation unit derived by code, brief, one to three pages, the plan (`scroll_v3`: the proposal's shape and two or three section intents, with `scroll_v2` null; `0124_recipe_v3_plan` widened the check from `0111`'s pinned plain v2 plan, which a row from before may still hold), the proposing run and the check numbers. Authoritative, shared and nonpersonal | None: shared content       |
| `content.concept_releases`                              | `0117_topic_catalogue`                           | One row per catalogue release (D-419): its number, the SHA-256 digest of the catalogue it made, its source (`seed`, `plan`, `visibility`, `operator`) and counts. Append-only (a trigger refuses an update or a delete). Authoritative, shared and nonpersonal | None: shared content       |
| `content.concept_nodes`                                 | `0117_topic_catalogue`                           | The systems, topics and facets by stable id (never reused), parent, creation order (`seq`, a facet's site), `introduced_in`, `visible_in` (when a topic became servable), `retired_in`, status and `merged_into`. Only the last three and `visible_in` may change, once (a trigger); never deleted. Shared and nonpersonal | None: shared content       |
| `content.concept_node_revisions`                        | `0117_topic_catalogue`                           | Immutable revisions of a node: label, meaning, the identity of the wording, `compatible_with` (earlier wordings it only rephrases), `question` (0136, D-490; null when none), formation thresholds, a system's galaxy override (`galaxy_planets`, 0137), silhouette and haze. Shared and nonpersonal | None: shared content       |
| `content.concept_current`                               | `0117_topic_catalogue`                           | The one row that names the current release; it only moves forward | None: shared content       |
| `content.system_closeness`                              | `0127_system_closeness`                          | How close two systems are, 0 to 1 (three decimals), one row per pair (`system_a` < `system_b`), with the release that introduced it (#871). Set once: a trigger refuses an update or a delete, and an insert at or below the pointer's release. Outside the release digest. Shared and nonpersonal | None: shared content       |
| `content.recipe_proposals`                              | `0111_content_recipes`                           | One proposing run of the recipe brief role (D-412): its run id, planet, facet, UTC day and retry number, the frozen context it was sent (public pages and library text only), and `open` / `completed` / `failed`. Authoritative, shared and nonpersonal | None: shared content       |
| `content.topic_seed_sources` | `0120_topic_growth` | A research page already accepted for a recipe whose links code has read, once, with the outcome and counts (D-422). Shared, nonpersonal | None: shared content |
| `content.topic_candidates` | `0120_topic_growth` | A page code found by following those links, keyed by its canonical address, and what became of it: `pending`, `eligible`, `rejected` (the verdict code), `proposed`, `refused`, `admitted` (the topic made) or `blocked_unknown`; `not_before`, the first UTC day it may be proposed for again; and the owner's `approval` of the topic made (`pending`, `approved`, `rejected`, with who and when). Holds the page's public paragraphs while it can be proposed for or has become a topic. No person | None: shared content |
| `content.topic_proposals` | `0120_topic_growth` | One proposing run of the topic proposal role: the frozen context, the systems the model was offered, where the run stands and what code decided | None: shared content |
| `content.research_searches` | `0129_research_search` | The ledger of web searches (#895): one row for each query sent to the search provider, with its UTC day, who asked (`gap_loop` or `operator`), the planet, facet and host, the hash of the query (never its text), the state (`reserved`, `ok`, `failed`, `unknown`, `written_off`), the outcome code, the HTTP status, the number of results and, for a write-off, who and why. One query is sent at most once a UTC day (a unique index); every row counts against the day's cap. No snippet and no result text. Shared, nonpersonal; rows are kept 90 days | None: shared content |
| `content.research_page_candidates` | `0129_research_search` | The pages web search found for a planet and what code made of each (#895): keyed by planet and address, `eligible` (read, an article, giving the writer at least the topic-growth minimum of evidence passages) or `refused` (the code), with the title, passage count and opening of an eligible one. No page text. Shared, nonpersonal | None: shared content |
| `pgboss/content.grow-topics` | Queue declaration, no table | Cron at :24 and :54 (D-422): payload a version only, naming no person, page or candidate. Seeds candidates and proposes a place for at most one; it returns at once unless `KS_SUPPLY_GROWTH_ENABLED` and `KS_TOPIC_GROWTH_ENABLED` are both on | Nothing personal |
| `content.revision_reviews`                              | `0072_content_review_gate`                       | The review gate (D-138): one row for each v2 library revision that was stored held, its state `held` / `released` / `rejected`, and for a decision who (`cli:<operator>`), when and (rejection) why                                                                            | None: shared content       |
| `content.library_support_checks`                        | `0113_library_support_checks`                    | What a version of the library support check (D-415) said about a stored library revision: the state, the verdict code decided from the sentences, the counts and every sentence's outcome. Informs the operator at the review gate and is the measure of the check; releases and rejects nothing | None: shared content       |
| `content.release_topic_approvals`                       | `0115_content_release_policy`                    | The topics a person approved for the release policy (D-418): one row for each approval, who and when, and when, by whom and why it was revoked (`operator` or `withdrawal`). One live row for a topic at most. Approving changes nothing by itself: the policy is off until the owner switches it on | None: shared content       |
| `content.release_withdrawals`                           | `0115_content_release_policy`                    | Who withdrew a Scroll the release policy released, when, and what became of its topic's approval (D-418); the first withdrawal of a revision is kept | None: shared content       |
| `content.release_policy_looks`                          | `0115_content_release_policy`                    | The last look of the release policy's sweep at each held library revision: the hold code and the rules version, so the sweep pages past revisions that stay held (D-418). A hint: deleting one only makes the sweep look again | None: shared content       |
| `content.release_risk_raises`                           | `0115_content_release_policy`                    | Raises of one library revision's risk class (D-418): a model's or a person's proposal that the Scroll touches a sensitive category, so it waits for a person. Append-only (a trigger refuses any change), so a proposal can never lower anything                                               | None: shared content       |
| `content.coverage_revisions` / `content.coverage_heads` | `0022_content_coverage`, kind guard `0116`        | One immutable facet-to-block (a Reel's: facet-to-segment) mapping per correction or retraction, and one monotonic head per asset revision. `content.region_bindings` (`0037`) is the derived lookup by planet and facet                                                                                        | None: shared content       |
| `content.reel_orders` / `content.reel_attempts`         | `0053_reel_orders`                               | The business run "make a Reel of this script" and the ledger of every request sent to Cutroom for it (request bytes, state, pool claim, cost). See "Reels from Cutroom"                                                                                                           | None: shared public        |
| `content.cutroom_v2_orders` / `content.cutroom_v2_attempts` | `0130_cutroom_v2_reels` | The business run "make a Reel of this twin Scroll" (it freezes the facts and the request) and the ledger of every request to cutroom-v2 or adopted test cut: state, job, result, verdict, cost, copied file and published Reel. See "Reels from cutroom-v2" | None: shared public |
| `content.media_objects` / `content.reel_imports`        | `0014_media_reels`, name check relaxed in `0053` | Content-addressed Reel bytes and which Cutroom run became which Reel revision                                                                                                                                                                                                     | None: shared content       |

A revision’s document, provenance and identity are never updated; a content change is a new revision, and anything that rests on one (an exposure,
a saved item) keeps pointing at exactly the bytes it presented.

The storage adapter validates derived reading facts against the canonical Scroll block registry. Domain facts stay plain data; evidence checks declared interactions through content’s framework-free public predicate, without importing renderer schemas into domain/application code.

## Use cases and ports

| Operation                                                    | Caller                                                                     | Authority, effects, failure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `importEditorialScroll(source)`                              | Operator command `dist/operator.js content import-editorial --file <path>` | Allow-listed worlds only (`dev`, `stage`, `ci`, `local`; the command refuses elsewhere before touching the database). One transaction serialised per asset (advisory lock): compile the source at the current revision and compare the integrity hash (equal → refresh derived reading facts if needed (`facts_refreshed`), otherwise `unchanged`); otherwise compile at the next revision number and store the revision, its provenance and the asset's new current revision together (`created` / `revised`). Compilation is scroll-model's **admission** path (staged draft checks, honesty rules, copy check, code-set measures, integrity hash) followed by `admitDocument` on exactly the stored bytes. Refusals (`source_invalid`, `compile_refused` with `stage` and issue codes and paths, `asset_is_not_a_scroll`, `asset_withdrawn`) write nothing and never echo source text. |
| `FindOpenableAsset` (token `FIND_OPENABLE_ASSET`)            | experience                                                                 | The asset's kind, current revision, status and the document hash, inside the caller's personal transaction, no lock                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ReadScrollPlayFacts` (token `READ_SCROLL_PLAY_FACTS`) | play | The calls of one stored `scroll-document.v2` revision (stop id, kind, number of options, the right option) and the landmark its Final call awards (key and name, or none), read from the immutable document (not cached; a person locks at most four calls a Scroll). `undefined` for a revision that does not exist, is not v2, that the review gate holds or rejected (D-138), or whose asset is withdrawn (D-418). Play uses it, to judge a locked pick on the server (D-181) and to award the landmark (D-188), and social, before it lets a new question be put |
| The same type (token `READ_SENT_SCROLL_PLAY_FACTS`) | social | The same facts for a question that people have already put to each other: also from a revision that a newer format retired (D-535) |
| `OperatorReview` (token `OPERATOR_REVIEW`) | API operator routes (`operator.reviewList`, `reviewShow`, `reviewRelease`, `reviewReject`) | For the signed-in account: `not_found` unless the world is an operator world (`OPERATOR_WORLDS`: dev, stage, ci, local) and the account is an operator (`IsOperatorAccount`, D-044) and, for one revision, unless it is held. `list` and `show` read shared content (the stored document, its cover, the passages each part cites with their page titles, the checks' findings); `release` and `reject` are the review gate's own transactions with `decided_by` = `app:<fingerprint of the account id>`. No provider, no personal root (#780, "The review gate") |
| `ReadScrollReadingFacts` (token `READ_SCROLL_READING_FACTS`) | experience, evidence                                                       | The block weights and types, the owner of each nested block and the reading estimate of one stored Scroll revision (facts v2 for a v1 Scroll or a Reel, v3 for a v2 Scroll, v4 for a document v3 Scroll, whose units are beats), derived at admission from the document's code-set measures and validated on read. Old facts versions are derived from the immutable admitted document on read until re-import persists the current view; unsupported stored documents raise `READING_FACTS_REQUIRES_REFRESH` rather than masquerading as a lineage mismatch                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ReadRevisionTopics` (token `READ_REVISION_TOPICS`; `makeReadRevisionTopics(db)`) | experience | The topics of one admitted Scroll revision (the rows of `ReadEncounterTopics`), read on the pool for a lock-free read that holds no personal transaction. Public catalogue data. `primaryTopicOf(topics)` (public export) is the one rule for a Scroll's topic: its primary topic, else the heaviest (ties by id); play's landmarks use it, and `pictureStyleOfTopics(topics)` (also public) maps it to scroll-model's picture style for experience, whose application code may not import scroll-model |
| `ReadLivePictures` (token `READ_LIVE_PICTURES`; `makeReadLivePictures(db)`) | experience (the API's composition root binds it only when `KS_LIVE_PICTURES_ENABLED=1`) | The `ready` live code programs of one revision (`content.live_pictures`, migration 0132, #895, D-480), read on the pool: `[{ pictureId, program, kitVersion, title?, controls? }]`. Shared content, nonpersonal. The store (`adapters/live-picture-store.ts`: `putLivePicture`, `retireLivePicture`, `listLivePictures`) is written by the operator command `content live-picture` only: `checkLiveProgram` (`domain/live-picture/program-check.ts`, public) refuses a program over 16 000 characters or using one of sixteen words (defence in depth: the browser's sandbox is the boundary), and the revision must be a stored document v3 with a picture of that id. A picture has one ready program (a partial unique index); a new one retires the old in the same transaction. No model call. |
| `makeLivePicture(deps)(sample, options, signal)` (`production/live-picture/make.ts`) | Operator commands `content live-picture candidates` and `content live-picture make` (D-483) | The live code generator: best of three attempts at a program for one picture of a served mechanism Scroll, each written by MiniMax (`makeHarnessWriter`, role `content.live-picture-writer`, its own cap `KS_REASONING_LIVE_PICTURE_WRITER_*`, off unless set, 32,000 output tokens, no harness repair, its answers streamed so one over 300 s survives, D-485) and repaired up to twice from the checker's exact fault lines, run in a network-blocked Chrome inside the web's own frame (`adapters/live-picture-checker.ts`, `LiveProgramChecker`, 2 s to build and 250 ms a state, then the browser is closed), and scored by the strict Sonnet judge (`makeHarnessJudge` over `judgePictures`) from screenshots; when the best total is under the gate and the verdict names fixes, **one** judge-fix request (same role and harness, `judgeFix` on the `WriteRequest`: the judged program, its scores and its fixes; the checker's repairs still apply, bounded by `rounds`) asks for the whole program back with those fixes, the checker and judge see it, and the higher total wins, a tie keeping the earlier program, an unclean or unjudgeable new program leaving the earlier (`MakeOptions.judgeFix`, `JudgeFixReport`, `--judge-fix 0|1`; at most `best x (1 + rounds) + (1 + rounds)` writer and `best + 1` judge requests, `requestBounds`); the best total at or above `LIVE_PICTURE_GATE` (6 of 10) is stored with `putLivePicture`, else nothing and the fixed picture stays. The loop is pure over three ports; the example library is `fixtures/live-picture-library/programs.json`. Reads only: `listLivePictureCandidates`, `readLivePictureSource` (the revision must be the one the asset serves). |
| `RenderScroll` (token `RENDER_SCROLL`)                       | experience                                                                 | Reads the stored consumer document (never provenance), parses it on the client path, and **negotiates** it for the capabilities the client declared (D-012): unsupported blocks become readable fallbacks, essential ones are reported. A revision retired by a later document v3 is `not_found` (D-435). Parsed documents are cached (immutable, 32 entries), and the retirement check comes before the cache                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ReadReleasedFacetScrolls` (token `READ_RELEASED_FACET_SCROLLS`; `readReleasedFacetScrolls`) | geography (the facet Scrolls read, #977, D-491) | The released Scrolls mapped to one facet of a topic, split by the explanation units the caller says a person read: the Scrolls of those units (asset id and title, in the order of `readUnits`) and `hasUnread`, whether another released Scroll of the facet exists. Released means the asset is `admitted` and its current revision has active coverage binding the facet (as `readReleasedCoverage` judges it), so a held or withdrawn Scroll is never named and never makes `hasUnread`; a binding counts only while the given catalogue snapshot accepts the meaning it pinned; one unit is one explanation however many Scrolls carry it. It never names or counts an unread Scroll (D-078, D-491). Shared tables in the caller's transaction, no lock, no write. The rule is `domain/library/facet-scrolls.ts`. |
| `FindAssetForAction` (token `FIND_ASSET_FOR_ACTION`)         | experience actions                                                         | Does the asset exist, is it admitted, at which revision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `admitRecipeCoverage(ports, tx, recipe, ref)`                | The production publication hook only                                       | Inside the production transaction: lock the revision's coverage, read the stored document and provenance, derive the bindings from the recipe (`scroll-recipe-coverage.v1`) and append the next head, or return `not_admitted` with a code. Idempotent for an identical decision. No model call, no network, no personal root                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Catalogue` (token `CATALOGUE`; `makeCatalogue(db)`) | geography, scenes, supply, rooms, composer, experience | `current()` and `release(n)`: one `CatalogueSnapshot` (the topic catalogue, D-419). Reads shared tables on the pool; never blocks on a refresh |
| `RecipeBook` (`recipeBookOf(db)`)                            | production, supply's chooser, the review gate, `readmit-coverage`, the support-check replay (recipe family per asset) | `get(key)`, `servingBrief(brief)` and `all()` over the library plan and `content.recipes` (D-412). Read-only on the shared table; takes a database handle or the caller's transaction; no lock |
| `makeProposeRecipes(deps)(request, signal)`                  | Operator command `content propose-recipes --topic <planet> [--facet <facet>] [--dry-run]` | One `content.recipe-brief` request and at most one repair on the production harness; code checks every draft and stores the accepted ones as `checked` recipes with the run closed, in one production transaction. Run id from planet, facet, UTC day and role version: a redelivery pays nothing. Refuses unknown planets and facets and planets with no page held before any request |
| `makeProposeTopic(deps)(request, signal)` | Operator command `content propose-topic --page <url> [--dry-run]`; the scheduled `content.grow-topics` | One `content.topic-proposal` request and at most one repair on the production harness for a candidate page code found; code checks the answer and, in one production transaction under the catalogue's release lock, makes the release that admits the topic (not servable), settles the candidate and the run and closes the harness run. Run id from candidate page, the UTC day the attempt began on and which attempt it is: a redelivery pays nothing, an attempt of unknown outcome blocks the candidate and is never resent. Refuses a page that is no candidate or not open, and a catalogue with no room, before any request (D-422) |
| `makeSeedTopicCandidates(deps)(signal)` and `makeGrowTopics(ports)(signal)` | The scheduled `content.grow-topics` job | Seeding reads the links of research pages already accepted for recipes (a network wait, outside any transaction) and the candidate pages, and stores each with a verdict. The pass runs only while `KS_SUPPLY_GROWTH_ENABLED` and `KS_TOPIC_GROWTH_ENABLED` are on, within the growth cap, one at a time (D-422) |
| `makeFindPages(deps)(request, signal)` | Operator command `content find-pages --topic <planet> [--facet <facet>] [--dry-run]`; the gap loop's brief pass (`supply.brief-gap`), through Supply's `findPages` port | Web search for new research pages (#895, "Finding new pages by web search" below). Searches only on the research host list, one provider call at a time outside any transaction, each reserved in the ledger before and settled after; fetches every kept result with `fetchResearchPage`; stores `eligible` or `refused` candidates. Off unless `KS_RESEARCH_SEARCH_ENABLED=1` and a daily cap above 0: then it plans and reports, and sends, reads and writes nothing. Never retries: the same query is not sent again that UTC day, whatever came of it |
| `ChooseScrollRecipe` (token `CHOOSE_SCROLL_RECIPE`)          | supply (Create and the Planner's demand) | Which recipe (plan or stored) a catalogue brief commissions, from the recipe book and each recipe's standing, given which kinds the day's caps leave open and the unit a Planner opportunity aimed at. No lock, no write |
| `readmitRecipeCoverage(ports, recipes, {dryRun})`            | Operator command `dist/operator.js content readmit-coverage [--dry-run]`   | Lists every stored revision of generated Scrolls, finds each recipe by asset ID, and runs `admitRecipeCoverage` in its own short admission transaction; then every Reel revision whose provenance names a recipe, through `admitReelCoverage`. Idempotent. With `--dry-run` nothing is written. Returns counts; shared content only, refused outside the operator worlds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`adapters/cutroom/wire-v1/` is the byte-for-byte vendored Cutroom wire schema (CF-61): not built,
linted or formatted; verified by the `integrity` CI job.

## The starter Scroll (D-005)

`starter/why-the-sky-is-blue.editorial-scroll.json` is one original, authored explainer in
`scroll-document.v1` producer form (an `editorial-scroll.v1` source: publication facts, the authored
`scroll-draft.v1`, no claims because it states no digits). It is labelled `authored_editorial` (the
production record is set by code from the file's `reference`, so an authored piece can never claim to
be model-written) and is never presented as generated. Seven sections, text-family blocks only
(subheading, paragraph, list, quote, callout, disclosure), about four minutes. The build emits the JSON
next to the compiled code: in a release tree it is at
`node_modules/@knowscroll/backend/dist/modules/content/starter/why-the-sky-is-blue.editorial-scroll.json`.
`content/` at the repository root is frozen v1 data and is never read.

The v1 editorial compile (`compileEditorialSource`, `editorial-scroll.v1`) and this starter are the hand-authored editorial path, **not** the model writer, and they stay when the v1 writer is deleted (#818, D-443): 45 integration files, the release tests and the Maestro fixture world use the starter as the world's Scroll. Moving them to a v3 editorial fixture is a separate change (follow-up: "the v1 editorial compile and starter stay until the tests move to a v3 editorial fixture").

Jobs: none. Lock order: an advisory lock on the asset ID, then the asset row; admission holds no personal
root and never takes one. Erasure: none (shared content; stated above).

`reading_facts` (v2, v3 or v4, by the document's schema) is a refreshable derived view, separate from immutable document/provenance bytes. Re-importing an unchanged source repairs it under the asset admission lock without creating a revision.

## Removing the Scrolls of the retired formats (#791, D-437)

`content cleanup-old-scrolls (--dry-run | --run)` (worker operator, `apps/worker/src/old-scroll-cleanup*.ts`) removes every
`scroll-document.v1` and `scroll-document.v2` Scroll from the database it runs on, and everything that points at them, in the
worlds `local`, `ci` and `dev` only. The steps, the order and how to run it on dev are in
[the runbook](../../../../../docs/v2/operations/scroll-cleanup.md). Status: implemented, and runtime-verified on real PostgreSQL by
`tests/integration/modules/old-scroll-cleanup.test.ts`; not run on a deployed database.

Content decides what is old and removes what is its own; every other module removes or closes what points at an old revision through
its own `adapters/old-scroll-removal.ts` (`OldScrollRemoval`, `infrastructure/erasure/old-scrolls.ts`), and the worker composes them.

- **Old.** A revision of a Scroll asset (`content.assets.kind = 'scroll'`) whose `document_version` is `scroll-document.v1` or
  `scroll-document.v2`. `prepareOldScrolls` writes them to a temporary table, `old_scroll_revisions`, that ends with the transaction,
  with `whole_asset` true when every revision of the asset is old. Reels and document v3 are never old.
- **Whole assets** go with their revisions, provenance, reviews, support checks, release-policy rows, discovery chain, coverage, region
  bindings, series units and continuity links (either end old), then the asset. **A mixed asset** (a v3 revision beside old ones)
  keeps its v3 revisions and loses the old ones; when its current revision was old, `content.assets.revision` moves to its newest
  revision that is not held or rejected by the review gate. When none is left the asset is **held** (an asset already withdrawn stays
  withdrawn), whether the newest kept revision still waits for a decision or was rejected: that is where the review gate itself leaves an
  asset that was never released, nothing unreleased is served (the readers serve only `admitted`), and the recipe's next take still
  publishes the next revision. It is never withdrawn by the move: `publish` refuses every take of a withdrawn asset as `asset_conflict`
  (#800, D-439).
- **The repair of what the first cleanup withdrew (#800, D-439).** `findWronglyWithdrawnAssets` and `repairWronglyWithdrawnAssets`
  (`adapters/old-scroll-removal.ts`) find and fix a Scroll asset that is `withdrawn`, every revision of which is a kept revision the review
  gate rejected, and which has no row in `content.release_withdrawals`. The release policy's withdrawal is the only other code that
  withdraws an asset: it needs a `released` review and records the withdrawal, so it never matches. The command lists the assets in the
  dry run and the run (`wronglyWithdrawnAssets`: `count` and `assetIds`) and the run puts them back to `held`, in its own short transaction
  before anything else; when no old revision is left it does only that and clears nobody. Idempotent.
- **Rows with no foreign key** of a removed asset: its `content.made_to_order_scrolls` row; the `content.scroll_production_runs` that
  published an old revision or belong to a removed order; `content.recipes` whose asset went go back from `queued` or `produced`
  to `checked`; queued `content.check-library-support` jobs that name an old revision and queued produce jobs for a removed order
  (pg-boss `job` rows, also dead-lettered). Deleting a production run frees the take it spent along with the Scroll that take made.
  Every other run of the recipe (rejected, unknown, in progress) stays and still counts, and the reasoning ledger's runs and
  attempts (`writer_run_id`) stay, so no paid attempt is lost or sent again.
- **The guard exemption (0125).** The triggers on `content.coverage_revisions`, `content.coverage_heads` and
  `content.release_risk_raises` refuse every update and delete. Their function bodies now let a **delete** through only when the
  transaction set `knowscroll.old_scroll_cleanup` to `v1` (`set_config(..., true)`, local to the transaction) **and** the row's revision
  is a v1 or v2 revision in `content.asset_revisions` (`content.old_scroll_cleanup_allows`). The cleanup sets it around those three
  tables' deletes only. A delete with no setting, the coverage of a document v3 revision or a Reel, and every update are refused
  as before. The triggers themselves are unchanged.
- **Lock order and rollout.** One session advisory lock keeps two cleanups apart. The assets that go whole are withdrawn first in a
  short transaction; then every account is cleared; then one transaction removes everything else and takes row locks as it deletes.
  It does not stop the worker: a job that writes a reading of a removed Scroll between the Clear and the removal makes the removal fail
  and roll back (nothing changes), so stop the worker first, as the runbook says. It changes no table or index.
- **The authored starter Scroll** (`starter/why-the-sky-is-blue.editorial-scroll.json`, v1) is removed with the rest. Nothing imports
  it at start-up or on deploy: it is admitted only by the manual `content import-editorial` step, by the Maestro fixture world and by
  tests, all of which use their own databases except the manual step, which is not to be run on dev again.

## Document v3 editorial import and reading facts v4 (#759)

Status: **implemented**, CI-tested (`adapters/scroll-compiler-v3.test.ts`; the integration test
`tests/integration/modules/content-admission.test.ts` for the refusal below); not runtime-verified, because no
document v3 is admitted yet. **Planned**: beat coverage and the admission it allows (#761).

- **The source (`editorial-scroll-v3.v1`, `adapters/scroll-compiler-v3.ts`).** A hand-written `scroll-document.v3` as a
  file, apart from `editorial-scroll.v1`, which carries a v1 draft. `parseEditorialSourceFile` and
  `compileEditorialSourceFile` (`adapters/editorial-sources.ts`) choose the parser by the file's `schemaVersion`, so the
  same operator command, `content import-editorial --file <path>`, takes either. A v3 source carries:
  - `assetId` (a UUID, the asset's identity) and `reference` (a stable name, kept in the production record: code sets
    `authored-editorial` from it, so an authored Scroll can never claim to be model-written);
  - `recipe`, the library recipe whose topic and facets the Scroll covers;
  - `explanationUnitId` and `language`;
  - `claims` and `sources`, the passages the Scroll cites, as in `editorial-scroll.v1`;
  - `scroll`, the authored Scroll (`scroll-authoring.v3`), which scroll-model's `compileEditorialV3` checks in stages
    (shape, evidence, the stored document) and turns into the document and its `scroll-provenance.v3`.
  The revision number is not in the file: admission assigns it. The compile is pure, so the same source and revision give
  byte-identical output.
- **Admitted with its coverage, or not at all.** A document v3 Scroll would form nothing in the Universe without the
  coverage of its beats, so none is admitted without it (decision G1). `importEditorialScroll` stores the revision,
  attributes the planet of the recipe the source names as its topic, and admits its beat coverage in one transaction
  (see Coverage v3); if any of the three cannot be done it rolls back and refuses `coverage_missing` with the reason's
  code, writing nothing. A v3 source that does not compile is refused as `compile_refused`, with the stage and the codes.
- **Fixtures (`fixtures/document-v3/`).** Three sources, one for each topic of the design's `CONTENT.md`: the seasons
  (`seasons`: a cycle, a grid and a chart), the pump on Broad Street (`broad-street`: a plan, a chart and a flow) and
  Chesterton's fence (`fence`: a flow, a grid and a flow). Their kicker is "Fixture" and their reference is
  `fixture-v3-<name>`: they are for dev and CI only, never product content. The test compiles each, validates it on the
  client path with the checks on, and derives its facts.
- **Reading facts v4 (`adapters/reading-facts-v3.ts`, stored as `reading_facts` with `v: 4`).** `readingFactsOfV3` gives
  one unit per beat, in reading order, with unit type `beat`. Its weight is the one the document's own measures give the
  beat (its words and the asides beside it). A beat counts as read after 40 % of the time its words take at 230 words a
  minute, and never under half a second (`minVisibleMsOfBeat`, the bar of a v2 read stop). The reading estimate is the
  measures' reading time, so the seconds for figures and controls are in it. Sections and the takeaway are not units.
  `readingFactsOfV2` is unchanged, because a coverage head pins the hash of the facts it was decided for.
  `ReadingFactsSchema` validates v2, v3 and v4 on read.
  The evidence module does not accept facts v4 yet; it learns the beat unit with the shared clock and beat coverage
  (#761).

## Approved Cutroom reuse and Reel media

Status: implemented, CI-tested against real PostgreSQL. Related: S2.4, #233.

The worker operator `content import-cutroom-reel --run <uuid> --script <name>` imports only the
three D-005 approved runs (greenhouse, seasons-v5, tides-v4). Their original script/approval snapshots
and coordinator-read media digest/size pins are kept under `approved/`; frozen root `content/` is never
read or edited. `legacy-cutroom-<script>` is the shared explanation identity of Reel and future Scroll
siblings. GET-only loopback reads use the actual pinned upstream parsers, compiled to JS at build.
This importer spends nothing; new Reels are ordered through the Reel commands below.
The probe (`adapters/media/reel-probe.ts`) is shared by every Reel path; it accepts 24 or 30 fps, `avg_frame_rate` within 0.01
of either (a cutroom-v2 cut reports `10882560/362747`, 30.0004), and records the measured rate in `probe.fps`. 25 fps is refused.

Import validates terminal/run/request identities, every chosen/used engine check and shot/degradation
coverage. Cutroom places up to three pictures; other shots can be text-to-video and need no chosen
picture. Wire v1's `used` flag attests inclusion in the completed render; it exposes neither take mode
nor a take-to-picture relation. Result stills must still join chosen pictures by picture and shot ID,
and each chosen picture's shot must have a used take or degradation. Import then opens a contained
regular engine artifact, stream-stages, hashes, ffprobes H264/AAC
portrait 24fps 48kHz stereo/20–120s/faststart, installs bytes, and commits an immutable revision with
internal provenance in one short admission transaction. No network, media copy or probe is inside that
transaction. Nonfixture imports must match the frozen approved SHA-256 and size; a repeated run is
unchanged. Engine witness evidence is labelled **engine-attested, not independent**. Absolute paths
are neither documents nor diagnostics; captions are burned into the real approved MP4s.

Migration `0014_media_reels` adds shared `media_objects` (logical key/backend/checksum/size/MIME/revision/
probe) and `reel_imports` (run → immutable revision/media). Shared data is retained across personal reset.
`--fixture` is accepted only in `ci`/`local`, and a DB trigger additionally confines fixture rows to
`ks_it_*`/`knowscroll_fixture_*` disposable databases. Fixture titles/documents are explicitly labelled.

The API reads media only through a caller-owned exposure at its live privacy epoch and an admitted
asset. The consumer `reel-document.v1` contains logical media keys, title/summary/duration/dimensions and
truth/fixture/caption labels; internal production/checks/approvals never appear in it. Media grants are
separate ephemeral access credentials, never content provenance or consumption evidence.

## Generated Scroll production

Production runs as `content.produce-scroll` worker jobs (`content.produce-answer`, D-267, was the answer to a person's question: it has no writer any more, #818, D-443), sent by Quartermaster and by the operator's
`content produce-library`. The operator's `content produce-scroll --topic <recipe key> [--take n] [--dry-run] [--resume]` runs one recipe
of the library plan (the keys are the record keys in `domain/library/`; an unknown key is refused
before any database or provider work). It runs one content-owned writer call through the explicit
nonpersonal harness (0013), never a personal universe: research and evidence passages by code, one
writer call that cites them, deterministic compilation, and at most two repairs (the second only for copies, D-445), so **three model
requests per recipe at most** (the document v3 writer is the only writer: the v1 and v2 writers are deleted, #815, #818); uncertain attempts are never resent. Publication closes the writer run and
stores the immutable admitted revision in the same production-root transaction. Research and model
waits happen outside it. The same version reruns idempotently; explicit resume continues the frozen
job after a crash. The operator's `content writer-spike-v3` runs the document v3 writer in two arms on library recipes and reports; it admits and publishes nothing (#771; "Writer v3 and the v3 spike" in the production README). A recipe the plan marks `scrollV3` is produced by the same job with its own production version (`scroll-production-v3.v7` since D-452 and `.v6` since D-450: plans changed with the writer kept; `.v5` since D-445: a second repair when the first repair's findings are all copies, and a repair changes only the parts its notes name; `.v4` since D-444: a figure finding says in the repair notes where the figure is, a copy note lists up to four runs and a picture's words are the writer's own; `.v3` since D-441 named the part and the words of a copy and told a chart it has its marks; `.v2` since D-438 left out a link the compile cannot place; the `.v1` to `.v6` revisions keep their lineage) and the v3 writer (one reply, arm (a), #783), and is held for review; its publication verifies the lineage of a document v3 and writes its topic attribution and coverage (#772, #783, **implemented**; no recipe is marked yet, see [production/README.md](production/README.md)). A recipe the plan marks `scrollV2` is produced by the same job as a v2 Scroll
(D-129, implemented). The plan marks the four Seasons recipes (D-137), the thirty-five recipes of four systems (D-199) and the fifteen kit recipes of Earth & sky and Space (D-217), and a v2 library Scroll is stored **held** until an operator releases it (D-138, "The review gate" below). `content regenerate --only <keys>` makes another take of one whose Scroll is served (D-197), three takes to a production version. See [production/README.md](production/README.md) and the
[operator runbook](../../../../../docs/v2/operations/scroll-production.md). Fixture CI and real
provider/browser evidence are separate requirements; no authored starter is labelled generated.

## Recipes in Postgres and proposing new ones (#674, D-412)

The library plan (`domain/library/`) is still the code-owned source of the planets, facets and the first recipes. A recipe can also
live in `content.recipes`, and the system can propose new ones for planets and facets that already exist. Nothing here makes a topic.

- **`RecipeBook`** (`application/recipe-book.ts`, adapter `adapters/stored-recipes.ts`): `get(key)`, `servingBrief({topicId, facetId})` and
  `all()`. Code recipes first in plan order, then stored ones; `servingBrief` never returns a retired recipe, `get` does (its Scroll still
  belongs to its planet). Production's subject, publication attribution and coverage, the recipes' standing, the chooser, the review gate's recipe
  name, `readmit-coverage` and the what-if page fallback ask the book. A code recipe behaves exactly as before.
- **A stored recipe's key** starts with `gen-`, a slug of the title and eight hash characters; its asset id is `stableUuid` of the key and its
  explanation unit is `<key>-v1` (`domain/library/generated.ts`). The prefix is how code that holds only a key (a job payload, a run row, the
  request bound) knows it is a stored **document v3** recipe (#781): `productionVersionOf` and `requestBoundOf` need no lookup, and `parseProductionRecipe` accepts the
  shape (`subjectOf` then asks the database, and refuses a retired or missing row). Its plan is the proposal's `shape` and section intents
  (`content.recipes.scroll_v3`, read strictly by `bookRecipeOf` into `scrollV3`), with no misconception and no pictures: the writer picks the kinds from
  the closed set by what its passages hold, and the statement picture is always available. A stored row that still holds the old plain v2 plan is refused
  as a plan problem (`stored_recipe_plan_not_v3`), never written by the v3 version. The document v3 writer produces a stored recipe (#783): a held `scroll-document.v3`, as a v3 code recipe's is.
- **Proposing** (`production/propose-recipes.ts`, role `production/recipe-brief.ts`): the operator's `content propose-recipes --topic <planet>
  [--facet <facet>] [--retry <1-2>] [--dry-run]` builds the frozen context (the planet, its facets and how many recipes each has, the title and one
  line of every recipe it has, and the pages code already holds for it, read from the research its recipes' jobs froze), freezes it in
  `content.recipe_proposals`, asks the role once (and repairs once), and checks each draft with `checkRecipeDraft`
  (`domain/library/recipe-draft.ts`). A draft carries a `shape` (argument, mechanism or story) and two or three section intents (4 to 120 characters, plain text, all distinct) beside its title, facet, brief and pages; the brief and the sections may not name a quiz or anything interactive, and may name a picture. A draft is accepted only if its shape matches the library rules, neither its title, its brief nor a section carries an
  address (`://`, `www.`, a dotted host) or markup (angle brackets, backticks, Markdown links), its facet is the planet's (and the one asked for),
  every page is a candidate that passes the research URL rule, the pages' passage pool is 6 to 63, it is not a near-duplicate of a recipe of the
  planet (the same words, or the same facet on the same pages in other words), and its derived identity is free. Refusals are codes.
  **The checks are made again where the recipes are stored**: one production transaction takes the planet's advisory lock
  (`lockPlanetRecipes`), reads the recipes that exist now, judges every draft against them, stores what passes, settles the proposal and closes the
  harness run. Two runs or operators that propose the same angle at once cannot both store it; a kept answer is judged against today's library, not the
  one it was sent against. The run id comes from planet, facet, UTC day, retry number and role version, and the first delivery's frozen context is what
  every later one sends, so a redelivery never pays twice and never meets `request_mismatch`. A run that ended without recipes reports `closed_failed`
  with `nextRetry`: ask again the same day with `--retry` (at most twice). An attempt of unknown outcome, a refusal of the harness and a scope that
  refused leave the run open and are never resent. A planet with no page held, or an unknown planet, facet or retry, costs nothing.
  `content recipes [--status]` lists the stored recipes without any body text, with `stoppedBy` (`recipe_retired` or `topic_retired`) and, for a recipe retired by
  hand, its reason. `content recipe retire --key <key> --reason "<why>"` retires one stored recipe (`retireStoredRecipe`, `adapters/recipe-proposals.ts`, D-482).
- **Choosing**: `chooseScrollRecipe` may choose a stored recipe (any non-retired one whose standing is open) for Create and for the Planner's demand,
  after the plan's own recipes. A code recipe the plan marks v2 or document v3 is still skipped (D-138). `ChooseRecipeOptions.allow` carries what each cap leaves
  open, and `plannedUnit` the explanation unit a Planner opportunity aimed at: it only puts that recipe's facet first, and is kept nowhere. Supply
  counts growth (`KS_SUPPLY_GROWTH_DAILY_CAP`, default 10) apart from a person's and the Planner's Create caps.
- **Held**: a stored recipe's Scroll goes through the review gate below like any document v3 library Scroll, so nobody is served it before `content release`.
  The recipe's status moves with its job: `checked` to `queued` when the first job row is created, `queued` to `produced` in the transaction that stores
  the Scroll (`production/store.ts`). A recipe whose three counted takes were rejected is `stopped` and never chosen again, and so is a recipe of a topic that was turned down (retired in the catalogue, or rejected by the owner as a grown topic: `readRetiredTopics`) unless its Scroll is served, held or being written; a queued job for one ends at its research stage as `rejected` with the code `topic_retired`, before any research or model request (`production/produce.ts`, D-482). Every reader of a standing (Create, the gap loop, a person's ask) goes through `readLibraryStatus`, which names the cause in `stoppedBy`. A take that ended `asset_conflict` on an asset that is not withdrawn does not count (D-439).
- **Flow**: `content propose-recipes`, then `content produce-library --only <key>`, then `content review-list` and `review-show`, then `content release`.
  See the [runbook](../../../../../docs/v2/operations/scroll-production.md).

Status: implemented, with integration tests on real PostgreSQL and a labelled fixture model (`tests/integration/modules/content-recipes.test.ts`). Not runtime-verified on dev: no real provider call has been made for it.

### Shared reads for the gap loop (#674, D-414)

Supply's gap loop finds where the library is thin and commissions production for stored recipes with no person, so Content serves it the reads it needs over
the process's database handle, on shared tables only, never a personal scope (`adapters/gap-reads.ts`, bound by `sharedLibraryProviders`):

- **`ReadReleasedCoverage`** (`readReleasedCoverage`): the released Scrolls by planet and facet, as distinct explanations (a Reel and its Scroll twin count once).
  Released is an asset `admitted` whose current revision has admitted coverage in `content.region_bindings`, the lookup the coverage head's trigger keeps in step
  with admission, correction and retraction: a Scroll held for the operator's read is not an admitted asset, and a withdrawn one is no longer. A planet with
  nothing released is absent from the list.
- **`ReadGapRecipes`**: the recipes that would serve a planet (and facet), code and stored, with each one's production standing and the take a send should
  name. A retired recipe is never listed. The loop uses it to see whether the hole is already being filled, whether a stored recipe waits to be produced and
  whether a proposal is due.
- **`ReadRecipeStates`**: the standing of named recipes, for a commissioned gap to see whether its Scroll was released.
- **`ChooseSharedScrollRecipe`**: Create's chooser (`chooseScrollRecipeIn`) over a handle, the same rule whoever asks; `readScrollProductionIn` likewise.
- **`propose-recipes` may be sent a UTC day** (`ProposeRecipesRequest.day`), which replaces today's date in the request's identity: the gap loop pins the day
  of an attempt, so a redelivery after midnight is the same request and is answered by the ledger. Absent, it is today, as before.

Status: implemented, CI-verified on real PostgreSQL (`tests/integration/modules/supply-gaps.test.ts`); not runtime-verified on dev.

## Topic growth: new topics under the systems that exist (#674, D-422)

The plan and `content catalogue sync` are still how the owner adds a system or a topic by hand. Topics can also **grow**, under an **existing** system
only, from pages the library already trusts. Code finds the candidates and decides which may be proposed for, a model places one and names its facets,
code admits it or not, and the topic waits, invisible, for the same supply every topic waits for (D-419). Every Scroll made for it is held for an operator's read.

- **Seeding** (`production/topic-seeds.ts`, tables `content.topic_seed_sources` and `content.topic_candidates`): the research pages of every recipe that is not retired
  are the sources, each read once (again after a day if the network failed it) with the link reader of `infrastructure/research` (links of the prose, allow-listed hosts only, articles only). The links that are
  not a recipe's own page, not a candidate already and not shown to be a list, a disambiguation or a namespace page by their address become `pending` candidates (ten
  a source). Pending candidates are then read (five a pass) and decided by code (`domain/catalogue/topic-growth.ts`): `rejected` with a code (`not_an_article`,
  `disambiguation`, `list_page`, `stub` below eight evidence passages, `duplicate_topic` when the title's words equal or share 0.6 of an existing topic's label,
  `duplicate_page` for a redirect to a page already known, `recipe_page`, `page_unreachable`, or `page_<fetch code>`), or `eligible`, keeping the page's paragraphs.
  No person, no demand and no model is involved. Output of the operator's list is codes and counts.
- **Proposing** (`production/propose-topic.ts`, role `production/topic-proposal.ts`): `content propose-topic --page <candidate address> [--dry-run]`, or the scheduled step. One
  `content.topic-proposal` request and at most one repair, background class, on the production harness. The frozen context is built by code: the page's title and
  lead passages, a **shortlist of the systems that have room** under the size limit (`KS_TOPIC_GROWTH_MAX_PER_SYSTEM`, default 12, counting topics that are not servable),
  with some of the topics each has, and one topic of the catalogue as the shape of an answer. The model returns one topic or none: a system id from the list, a
  label, a one-line meaning, **the topic's question** (one sentence ending in "?", drafted in this same call, role version `topic-proposal.v3`, D-490) and three to five facets, each with a label, a meaning and a quote copied from one passage. It never writes an id. The run id is
  derived from the candidate, the UTC day the attempt began on (pinned on the candidate) and which attempt it is, and the first delivery freezes its context in
  `content.topic_proposals`, so a redelivery sends the same request and the harness answers from its ledger: nothing is paid twice, a crash between the answer and the
  store loses nothing, and an attempt of unknown outcome blocks the candidate and is never resent. A refusal of the harness that sent nothing (no provider, scope off, the role's failure brake) pauses the run and blocks nobody. A conclusive failure is counted and the candidate waits
  for the next UTC day (`not_before`); it is asked about twice at most, on different days. A page no system offers itself for is backed off the same way and the pass moves on to the next candidate.
- **Admission** (`admitTopicProposal`, then the catalogue's own `planRelease`, D-419): the system must be one that was offered, exist and have room; no address or markup; the question is one sentence ending in "?", 8 to 120 characters, and is not the label or the meaning said again (`question_shape`, `question_copies_label`; the policy is `topic-growth.v2`); the label shares a key word with the page's title; each facet's label and meaning share two with the passage it quotes;
  the id is `<system>.<slug of the label>` and must not be taken by any node of any status; no existing topic in any system has the same label or nearly it; facet
  labels are distinct and there are at least three; every quote is a stretch of one of the page's own passages and no two quote the same stretch. It is checked again
  and the release made in **one production transaction** under the release lock (`appendReleaseIn`), against the catalogue as it stands then, with the candidate and
  the run settled in it. The release's source is `growth`. A refusal makes no release and refuses the candidate with a code; its text is dropped.
- **Not servable until supply, and until the owner approves it.** The new topic is invisible (not offered, matched, listed, or made a room, D-419). `content.topic_candidates.approval` is `pending` until an operator has read the topic's label, meaning, **question** and facets (`content topic-candidates --status admitted`) and decided (the question is approved with the topic and may be changed afterwards with `content catalogue set-question`): `content topic approve --topic <id>` allows it to become servable (and makes it so at once if it has its supply), `content topic reject --topic <id>` retires it and its facets by a release. `showServableTopics` never shows an unapproved topic, and the store of releases refuses any change that would (`not_approved`). The gap scan sees it as a `thin_planet`
  hole and the gap loop's brief job proposes its first recipes: `propose-recipes` counts the page a topic grew from as a page held for it (`readTopicOriginPages`). Its Scrolls are
  held, read and released by an operator; at three released explanations over two facets `showServableTopics` makes it servable in a release of its own.
- **The scheduled step** (`production/grow-topics.ts`, queue `content.grow-topics`, `production/topic-growth-events.ts`): twice an hour, one pass at a time. It does
  nothing unless `KS_SUPPLY_GROWTH_ENABLED=1` **and** `KS_TOPIC_GROWTH_ENABLED=1` and the production grant is held; the operator's `content propose-topic` runs under the same session lock, so the two never run at once. Within the growth cap: no proposing run once today's runs reached
  `KS_SUPPLY_GROWTH_DAILY_CAP`, none while as many topics wait for supply as that cap, none when every system is full. It seeds when fewer than three candidates are eligible and
  proposes for at most one (a run in flight first, then the oldest eligible). `content topic-candidates [--status]` lists the candidates (an admitted one shows the topic's label,
  meaning, question and its facets' labels and meanings, so a person can read the model's words before the topic is served).

Status: implemented, with integration tests on real PostgreSQL and a labelled fixture model and fixture pages (`tests/integration/modules/topic-growth.test.ts`). Not runtime-verified on dev: no real provider call or page fetch has been made for it.

## Finding new pages by web search (#895, D-013)

The gap loop may only propose recipes from pages code already holds for a planet (the pages its jobs froze, and the page a grown topic came from), and most planets hold one or two,
so its Scrolls retold released ones. Web search lets it find new pages. It is **off in every world** until `KS_RESEARCH_SEARCH_ENABLED=1`, a daily cap above 0 and a key (D-414's style of switch);
the owner's runbook is in [`docs/v2/operations/scroll-production.md`](../../../../../docs/v2/operations/scroll-production.md).

- **Search never adds a host** (`domain/library/page-search.ts`, `production/find-pages.ts`). Queries are built by code from the planet's and its facets' catalogue labels and a host
  (`site:<host> <planet> [<facet>]`): Wikipedia always, then the hosts the planet's own recipes use, then its system's, at most three hosts and four queries a run. A result is kept only when
  the research URL rule accepts it (a host on the list, https, no query, port or credential), it names an article (not a namespace, disambiguation or list page) and the planet does not know it.
  Everything else is counted and dropped by code. Every kept result is fetched with `fetchResearchPage`, which refuses what is off the list again, and only what code fetched and froze can be
  cited. A search snippet is never evidence and nothing of a result but its address reaches a table; a result's title is replaced by the title of the page code read.
- **What becomes a candidate.** A page code reads is `eligible` when it passes the topic-growth filters (`candidateVerdict`) and gives the writer at least `TOPIC_GROWTH_POLICY.minEvidencePassages`
  evidence passages, counted by `evidencePassageCount`; otherwise it is `refused` with a code (`stub`, `list_page`, `disambiguation`, `not_an_article`, `redirected`, `page_<fetch code>`). A page is read once
  for a planet. A fetch that failed in a way that may pass (a timeout or reset, HTTP 408, 425, 429 or 5xx) stores nothing, so a later search reads the page again; a page that is gone (404, 410) or
  that the host refuses is stored as refused. A page that moved is read once, even when the address it moved to is queued too. At most six pages are fetched a run and no call starts after 150 seconds.
- **The ledger** (`adapters/research-searches.ts`, `content.research_searches`): a query is reserved in its own short transaction (one advisory lock counts the day's rows against
  `KS_RESEARCH_SEARCH_DAILY_CAP` and inserts) before the call, the call runs outside any transaction, and the row is settled after it: `ok` with the number of results, `failed` with the
  code and status, or `unknown` when the request may have been served (a timeout, a reset, a 502 or 504). The same query is not sent twice in a UTC day, whatever came of it; the next UTC day asks it as a new query. A reservation that stands for 30
  minutes becomes `unknown`; an operator settles an unknown search with `content search-settle` (`written_off`). No retry, no resend, no snippet.
- **In the gap loop** (`supply.brief-gap`, Supply's `findPages` port, composed by `apps/worker/src/growth-jobs.ts` only when search is on): before the pass asks the brief role about a
  `shallow_planet` or `empty_facet` gap it looks for pages if the planet has no unused eligible page, once a UTC day for a planet, and not for seven days after an answered look that stored no page (`lastSearchGaveNothing`: only a search that came back `ok` is a look, so a failed or unknown one never keeps a planet waiting; search results change slowly, so asking again would only spend the cap). A failure of search never stops the pass. An operator's `content find-pages` is held to none of these.
- **The recipe proposal** (`production/propose-recipes.ts`, `domain/library/page-search.ts` `chooseCandidatePages`): the candidate pages include the planet's eligible found pages beside the job-held
  ones and the origin page. A found page that no recipe of the planet names and no job held is **fresh**: listed first, newest first, marked `new` in the frozen context. At most eight are listed,
  the fresh ones first and then the most used old ones; with nothing fresh the list is exactly what it was. A proposal's drafts are checked against the pages the model was shown (read back from
  the frozen context) as well as the pages held now, so a page search found since never turns a paid answer into `page_not_candidate`.
- **Operator commands** (`apps/worker/src/research-search-operator.ts`): `content find-pages --topic <planet> [--facet] [--dry-run]`, `content search-ledger [--day] [--state] [--limit]`,
  `content search-settle --id <id> --reason <text>`. They print counts and codes only.

Status: implemented, with unit tests (the adapter on a fake transport, the query builder, host filtering, the candidate choice) and integration tests on real PostgreSQL with a labelled fixture
provider and fixture pages (`tests/integration/modules/page-search.test.ts`, `page-search-recipes.test.ts`). **Not runtime-verified on a world**: the adapter has made no real call itself. The provider's endpoint, header, body and answer shape were confirmed by one real call the coordinator made on 9 Dec 2026 (see `infrastructure/research/README.md`); the first search on a world is the first run of this code.

## The review gate for library v2 Scrolls (D-138)

Status: **implemented**, runtime-verified on real PostgreSQL with labelled fixtures, not yet on dev.

No state existed between "admitted" and "served": an asset's `status` was `admitted` or `withdrawn`, and every
read follows its **current revision** (`assets.revision`). The gate uses that pointer, so it adds almost no
machinery.

- **Hold.** Production of a document v3 library recipe (`ProductionSubject.scrollV3`, however the job was sent) stores the
  revision, its provenance, its topic and its coverage as usual, but does not advance the current revision. A new
  asset is created with status `held`. A `content.revision_reviews` row says `held`. The production job is
  `published` and records the code `held_for_review`. (A v1 recipe and a made-to-order Scroll once published straight away; nothing writes either now, #818.)
- **Invisible.** Pointer reads (discovery, navigation, series and related moves, region candidates, the
  Universe, opening a Scroll, `production-status`) never see a revision newer than the pointer or an asset that
  is `held`. Reads that take an exact asset and revision from their caller (exact encounters, the stored
  document for rendering, shareable and saved metadata, topics and attribution, the source pages a what-if may
  draw on, the check that a report names a revision a person could have met, and the coverage mapping that
  formation reads) also refuse a revision whose review state is not `released` (`adapters/review-gate-sql.ts`).
  The coverage write path (publication and `readmit-coverage`) still reaches held revisions.
- **Document v3 (#772, #783; implemented).** The gate reads a held `scroll-document.v3` too. `review-list` carries its title, reading time, coverage and, as `v3`, its beats, its pictures by kind and its controls (`stops` is the beats and `calls` is 0). `review-show` prints it with `reviewTextV3`: kicker, title, dek, every section and beat with the picture it shows in words, its linked phrases, its control and the words of each state it reaches, quotations with who said them, asides, "To sum up" and the ask suggestions. With `--sources` the passages each part cites follow it; the parts of a v3 are its beat, aside and picture ids and `takeaway` (`ScrollProvenanceV3`). The listing and the text of a v1 or v2 Scroll are unchanged. Release needs an active coverage head, as before (`coverage_missing`).
- **Answer check (D-198).** `review-list` and `review-show` carry what the answer check said about the calls (`passed`, `repaired`, `unchecked`, or `not run` for a revision made before it); `reviewTextOf` prints it under the header.
- **Support check (D-415).** The library support check's verdict is **hidden by default**: `review-list --show-check` carries `supportCheck` (the verdict by the policy in force, the state and the counts, `null` while it has not run; no sentence) and `review-show --show-check` prints its verdict, the sentences that passed as stating no fact, the sentences to read first and a "Not covered:" line, so the decisions it is measured against stay the operator's own. The check, its queue, its sweep and the replay that measures it against these decisions are in the [production README](production/README.md); it releases nothing and only a revision with a row here can be checked.
- **Standing.** `readLibraryStatus` reports `held` (with `heldRevision`), not `published`, and for a v2 recipe (or a recipe planned as document v3, which counts as published only while its current revision is a v3) its `regeneration` state, `takesLeft` and `check`. `produce-library`
  skips it, a second take is refused while the first is held, and Quartermaster's `chooseScrollRecipe` never
  picks a v2 recipe, because no person's ask could be answered by a Scroll that waits for a read. A group that
  named a recipe before the plan made it v2 reads as stopped (`readScrollProduction`), so a join never sends its
  job again. Once every recipe is v2, Create commissions nothing; S-6 (waves) and S-7 (ask orders) own what fills
  the library and answers a question (D-138).
- **Decide.** `adapters/review-gate.ts` (`makeReviewGate`): `list`, `show` (the Scroll as plain text, with
  the cited passages on request), `release` (the revision becomes the asset's current revision and a `held`
  asset becomes `admitted`; never backwards; idempotent) and `reject` (final; the take is spent and the next
  take writes the next revision). The rules are pure in `domain/review.ts`. Each decision is one short
  transaction under the asset's admission lock. Operator commands: `content review-list`, `review-show`,
  `release`, `reject` (`apps/worker/src/review-operator.ts`, the runbook). Each decision also writes one
  `content.review_decided` event-log line (recipe key, outcome, revision, a refusal's code; no text).
- **On the app's screen (#780; implemented, unit and integration tested, not yet runtime-verified on dev).** An operator can read a held revision in the app as a reader sees it and decide it there (owner decision 7 on #771). `adapters/operator-review.ts` (`makeOperatorReview`, token `OPERATOR_REVIEW`, the `OperatorReview` port in `application/operator-review.ts`) has four calls, all for the signed-in account: `list` (the held revisions: title, kicker, document version, held since, recipe, primary topic, coverage, reading minutes, the answer check's one word and the support check's verdict), `show` (the stored document as stored, the `offer-cover.v2` cover Explore would be sent, the passages each part cites with the title of their page and never an address, the answer check's flags and the support check's verdict, counts and the sentences to read first), `release` and `reject` (the review gate's own functions, so the same rules, lock and idempotence as the CLI). **Authority:** every call first checks the world (only `OPERATOR_WORLDS`, as the CLI's commands: in `live` every call is `not_found`) and asks the `IsOperatorAccount` port the API binds to `KS_OPERATOR_ACCOUNTS` (D-044), and answers `not_found` to anyone else, and, for one revision, to a revision that is not `held` (decided, rejected, unknown asset or revision); the API answers all of them with the same 404. **Who decided:** `decided_by` is `app:` and a 16-character fingerprint of the account id (`deciderOfAccount`), never an address or the account id, so shared content stays free of personal data. It never starts with `cli:`, so the support check's replay (D-415) does not count a screen decision as the operator's blind answer: the screen shows the verdict. A release the gate refuses (`coverage_missing`, `not_newer_than_served`, `asset_withdrawn`, `revision_rejected`) is an answer, not an error. The routes are `operator.reviewList`, `reviewShow`, `reviewRelease` and `reviewReject` (`packages/contracts/src/operator-review.ts`, `apps/api/src/http/operator.controller.ts`); the controller logs `content.review_decided` like the CLI. Tested in `tests/integration/modules/operator-review.test.ts`.
- **Lock order.** Production root, job row, asset advisory lock, asset row, review row. Release and reject take
  the asset lock, then the asset row, then the review row, and no personal root.
- **Erasure.** None: shared content. `decided_by` is the operator's shell user (`cli:<name>`) or, for a decision on the app's screen, `app:` and a fingerprint of the account id; never an address and never a person of the product's own data.
- **Not guarded** (they take coordinates only from rows made for a served revision): snippet anchors, Keep position
  targets (also checked against the current revision), reading facts of an exposure, and series admission
  (which reads the current revisions).

## The release policy for held library Scrolls (#674, D-418)

Status: **implemented and off** in every world, runtime-verified on real PostgreSQL with labelled fixtures, not on dev.

While the library support check is measured against the operator's own decisions (D-415), a person reads every generated Scroll. This is the
mechanism that, once the owner turns it on, lets a worker release a later Scroll of a topic a person approved, and no other. It adds nothing to
the gate's states: a policy release is the gate's own `release`, with `decided_by = policy:<name>`.

- **Rules** (`domain/release-policy.ts`, pure). `decideAutoRelease` returns a release or the first failing rule as a code: a replacement of a
  served Scroll, unless it is a document v3 over a served v1 or v2 (`replaces_served`), no single primary topic, a sensitive Scroll, a topic nobody approved, an unreadable document, no active
  coverage mapping, an answer check that did not pass, and a missing (`no_support_check`), stale-version (`stale_support_check`), unchecked or flagged
  support check. `assessRisk` makes the class: the catalogue's systems, the words and every recorded raise each propose a class and the highest wins
  (`raiseRisk`), so nothing lowers it. `domain/release-sensitive-data.ts` is the one data file of the owner's sensitive categories (systems, whole-word
  keywords, recent years, and the keys of a document that are not its words), versioned as `release-sensitivity.v2`. The words are `proseOf(document)`: every
  string of the document's own fields except identity, versions, measures and the integrity hash, so no text is dropped by how it begins. A document v3 is
  read with `NON_PROSE_KEYS_V3`, which adds the ids its parts give one another; those are a list of their own because a v1 document has keys of the same names
  that hold words.
- **Document v3 (D-435).** The policy judges a model's document v3 as it judges a v2, and by the same rules: `adapters/release-policy-document.ts`
  parses a stored document as a v2 or a v3 (`policyDocumentOf`: readable or not, and its words) and the facts of each revision are read for **its own**
  checker version: a v2 by the v2 check, a v3 by the v3 check (`production/library-support-kinds.ts`, `heldSummaries` picks the version by the revision's
  `document_version`). A support result of the other version reads as `stale_support_check`, so a v2 result never stands for a v3. A v3 has no calls, so its
  answer check is the empty one and is recorded `passed` with no request; coverage is the active head (the gate also refuses a v3 without one). The rules
  version a hold is judged under includes both checker versions. A v3 that would replace a served v1 or v2 is released by the policy when every check passes (decisions 6 and 9 on #771;
  `mayReplaceServed`, from the served revision's document version, `servedDocumentVersion`), and its release retires what it replaced. A v2 that would replace a served Scroll, and a v3
  that would replace a served v3, stay for a person (`replaces_served`): no decision covers releasing a served v3 again without one. The policy is named `approved-topic-supported.v2`, so
  the rules version a hold is judged under moved and the next sweep reads again every revision it held under v1. The review listing and text of a v3 for an operator are not built yet.
- **The decision is made in the release transaction.** `adapters/release-policy.ts` (`makeReleasePolicy`: `sweep`, `releaseOne`, `approveTopic`, `revokeTopic`,
  `withdraw`, `proposeRaise`, `status`) passes the review gate a `ReleaseGuard`. Under the asset's lock the guard takes the policy lock, locks the
  topic's approval `for share`, reads the revision's facts again (asset status, topic and approval, coverage head, the support check of this checker version,
  answer check, document, raises) and runs `decideAutoRelease` on them, then counts the day's releases against the cap. The sweep's own read only finds
  candidates; nothing it read is passed on, so a topic revoked, a coverage retracted, a check replaced or a raise recorded after it looked still refuses the release.
  `adapters/release-policy-store.ts` is the SQL.
- **The sweep pages.** It reads the held revisions that pass the checks that need no body (a new asset, an approved topic, a mapping, a stored passed verdict of
  this checker version), least recently looked at first (never looked at before any), 100 to a page and at most ten pages a pass, and records what each
  stayed held for in `content.release_policy_looks`. A revision looked at in this pass is not returned again, and one whose hold is permanent under the rules in force
  (sensitive, unreadable, no answer check that passed, no single topic, a flagged verdict) is skipped, so a crowd of revisions that stay held never stands in front of a new
  one and is not read again until the rules change. The cap is counted from `content.revision_reviews` under the advisory lock `content.release-policy`.
- **Job.** `content.sweep-release-policy` (`production/release-policy-events.ts`), every ten minutes, no model and no network. The worker's
  `release-policy-jobs.ts` consumes it on every worker; with `KS_CONTENT_AUTO_RELEASE_ENABLED` off (the default everywhere) it finishes having read nothing.
  `KS_CONTENT_AUTO_RELEASE_DAILY_CAP` (default 5, at most 500) bounds the releases of a UTC day.
- **Commands.** `content policy approve-topic | revoke-topic | withdraw | status` (`apps/worker/src/policy-operator.ts`, the runbook). Each change writes
  one `content.release_policy_changed` line; each release one `content.release_policy_released` line (topic and revision); a pass one
  `content.release_policy_swept` line. Counts and codes only.
- **Withdrawal** is the existing one (`content.assets.status = 'withdrawn'`) with the topic's approval revoked and who, when and what became of the approval recorded (`content.release_withdrawals`) in the same transaction. A withdrawn asset is not admitted, so every exact read that names a revision (an exact encounter, the stored document, the play facts that judge a locked call, the Ask and Quick answer facts, the source pages of a what-if) refuses it.
- **Measurement.** The support-check replay counts `cli:` decisions only; a `policy:` decision is never an answer key (`libraryCheckStore.decided`).
- **Lock order.** Asset advisory lock, asset row, review row, then `content.release-policy`; the approval row is locked `for share` in the release
  transaction, so a revocation waits for it. No personal root.
- **Erasure.** None: shared content. `approved_by`, `revoked_by` and `proposed_by` are an operator's shell user or a model's role, never a person of the product.
- **Not built:** a producer of raises (nothing writes `content.release_risk_raises` yet; `proposeRaise` is its port), and any switch-on: that is the owner's decision.

## Reading facts v3 and v2 delivery (D-128, D-129, D-130)

Status: **implemented**; runtime-verified on real PostgreSQL with labelled fixtures, not yet on dev.

- **Reading facts v3** (`adapters/reading-facts-v2.ts`, stored as `reading_facts` with `v: 3`): one unit
  per stop and call, each with a rule for when it counts. Only read stops weigh (the weight the
  document's own measures give them); a call weighs 0, so playing never stands in for reading and not
  playing never blocks it. A read stop counts after 40 % of the time its words take at 230 words a minute
  (never under the policy's half second). A call is seen when reported `locked` or `revealed`, never by
  being on screen and never by the option picked, and is stored as engagement only; its ten seconds stay
  in the reading estimate. The recap is not a unit. v1 facts (`v: 2`) and Reels are unchanged;
  `ReadingFactsSchema` validates either on read. A document v3 Scroll has its own facts, version 4 (units are beats; see
  *Document v3 editorial import and reading facts v4*).
- **Provenance** (`scroll-provenance.v2`, `asset_provenance`): the claims a Scroll cites, their sources,
  the production record and, for every stop, aside and the recap, the claims it cites. No new table.
- **Delivery.** `renderScroll` parses a stored revision on the client path by its schema and serves a
  v2 document whole to a client that declares `scroll-document.v2`, and a document v3 whole to a client that
  declares `scroll-document.v3` (`negotiateV3`); any other client gets `cannot_render`.
  Discovery (`readDiscoveryCandidates`) offers a client that cannot render the current revision the
  **latest earlier revision whose schema it declares** (`olderRows`) only where that current revision is a v2: a v1
  stands in for a client that has not learned v2 (D-129), until the v1 path goes. Where the current revision is a
  document v3 there is no fallback at all: its earlier revisions are retired (below, D-435), so an app that has not
  learned v3 is offered nothing for that Scroll. The substitute is read from the same query shape as every
  candidate, so the review gate still hides a held revision. Exact reads, offers and links are never swapped:
  a pinned document v3 revision is `cannot_render` and not read for a client that did not declare it.
  Direct open of a v3 asset by an old client ends in the document read's `cannot_render`.
- **Retirement (D-435).** A revision of an asset whose current revision is a `scroll-document.v3`, and which is earlier
  than it, is **retired: served to no one**. `adapters/retirement-sql.ts` holds the rule once (`notRetired`, and
  `isRetiredRevision` for a read with no query of its own); it is read from the asset's current-revision pointer and that
  revision's schema, so there is no table and no migration. A held revision is never the current one, so a held v3
  retires nothing, and a release retires the earlier revisions in the statement that moves the pointer. It is applied
  where a revision's content is opened by name: the encounter rows discovery reads (`rows`, so `readExactEncounter` and
  `readOfferEncounter`, and the fallback's own query), `renderScroll` (answers `not_found`, as any unreadable revision does,
  and asks before its cache, because retirement is the one fact about a stored revision that changes; the exposure document
  read goes through it, so an exposure opened earlier ends in `exposure_not_found`), and the stored-document reads of Ask,
  Quick answer (`readStoredEssay`) and call facts. It is not applied where only metadata or the person's own record is read
  (a saved or shared card says `corrected` and names the current revision, reports, export, erasure, attribution, coverage of
  past readings), nor where the current revision alone is read (the kept place, a shared moment). Deleting the v2 code and
  the v2 rows is a later step.
  `renderableFormats`, region candidates, the Planner's capabilities and the canary accept every Scroll schema.
  Keep position targets use a v2 Scroll's stop ids and a document v3's beat ids.
- **Beats as places (document v3, #763).** A beat id is accepted wherever a stop id is: the kept place, Ask
  (`scroll-ask-facts.ts` gives the beat's text and the Scroll's suggestions), Quick answer (the beats up to and
  including the reader's, and that beat's `simple`), Share a moment and Report. A beat's text is its passage for
  a room's residents (`proseBlocksOf`). A document v3 has **no calls** (decision I1): `ReadScrollPlayFacts`
  is `undefined` for it, so a lock and a Talk challenge find nothing and never fail. Traits (`traitsOfDocument`) read it as a
  `stage` Scroll with its misconception claim; no ranking constant changes.
- **Series total** (`readSeriesTotal`): the exposure context's `series.total` is the count of
  `series_units` of the series revision (D-130).
- **Snippet anchors for document v3 (#763).** A beat is a moment the same way (`momentOfBeat` in scroll-model, with
  the same `momentAnchorOf` and `anchorIsMoment`): the beat's id is the block, its whole text the range. A beat of
  a document v3 is never refused for being a call, because it has none. After a correction the anchor is `changed`,
  as for v2.
- **Snippet anchors for v2 (D-292).** A v2 Scroll has stops, not blocks. `snippet-anchors.ts` validates a snippet of one as a *moment*: exactly one whole read stop (`momentOf`, `anchorIsMoment` in scroll-model), in the v1 `scroll_passage` shape with the stop's id as the block, the whole text as the range and the hash of the words. A call stop, part of a stop, a changed hash and a block anchor are `invalid`. The quote is read from the exact revision and stored with the message. After a correction a moment is `changed` (no anchor map for stops). *Implemented; runtime-verified locally on real PostgreSQL, not yet on dev.*

## Discovery candidates and continuity

Status: implemented, CI-tested against real PostgreSQL. Related: #234.

Implemented backend capabilities, without navigation/API consumers: `ReadDiscoveryCandidates`,
`ReadExactEncounter`, `ReadContinuations`, `ReadNextLinks`, `ResolveContinuityLink`, `ReadEncounterTopics` and
`ReadSavedMetadata`. They run in the caller's already authorized personal transaction and read
shared admission only; they create no personal activity. Existing Scroll/media ports are preserved.
The present access model is shared admitted assets; no private-content access policy is invented.

`ReadOfferEncounter` (`readOfferEncounter` in `adapters/discovery-store.ts`) is `ReadExactEncounter` plus the
offer's cover, taken from the document of the row it already read (no second query), with the Scroll's picture style
(`pictureStyleOfTopics` of the topics the row also holds) beside a picture frame, so the cover draws its picture as the
opened Scroll does (#895). `coverOfDocument`
(`adapters/offer-cover.ts`) reads the kicker and reading minutes from a Scroll document of any version and,
for a v2 Scroll, the number of read stops and no figure (its stored stage names a kit that no code draws any more, #835); for a document v3 the number
of beats and, under `offer-cover.v2` only, its first picture drawn whole, every item reached and nothing lit (`coverFrameOfV3`, a `PictureFrame`, D-482). The cover version is the newest the session declared (`declaredCoverSchema`): a session that
declared only `offer-cover.v1` gets a v3's count and no figure (a picture frame is not a stage frame), and one that
declared neither gets no cover. It checks the result against `OfferCoverSchema`; a Reel, an unexpected stored shape
or an over-long kicker gives no cover, never an error. Implemented, CI-tested; not runtime-verified.

| Table (`0016`)                | Purpose, query, indexes                                                                                                                                                                                                            | Growth, retention, erasure                                                                                                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `content.discovery_revisions` | Admission-derived summary/facets, attribution version, indexed text and (0109) the stable random key `serve_rand`; keyed exact asset/revision. GIN text/facet indexes, the `serve_rand` index plus language/current-status/kind and explanation indexes on existing tables support bounded retrieval. | One bounded metadata row/revision; summary<=2000 characters, <=16 facets. Shared retained projection, no personal erasure.                                                           |
| `content.encounter_topics`    | Real primary/supporting/incidental attribution. Revision FK and topic/revision index; <=16 unique topics, positive weights sum<=1 enforced by SQL and domain validation.                                                           | At most 16 rows/revision. Shared retained facts; no personal erasure.                                                                                                                 |
| `content.series_units`        | Explicit versioned series/part -> immutable revision, primary series+revision+part and unique member constraint; asset/revision index supports exact metadata. No inferred total.                                                  | <=99 units/series revision; bounded admission batch<=100 units. Retained shared authority; no personal erasure.                                                                      |
| `content.continuity_links`    | Versioned explicit previous/next series step or related move, exact source/target revisions, strength and private authority reference. Unique active source+direction index; UUID lookup.                                          | <=3 active links/source revision. Replacements require a new ID and increasing link revision; older immutable facts remain inactive. Retained shared authority; no personal erasure. |

Revision insertion projects consumer-derived summary/text without altering document/provenance
bytes. Existing real revisions are backfilled. Topic authority `admitted-brief-taxonomy.v0` maps
only the actual approved seasons-v5/tides-v4/greenhouse concepts to `earth.seasons`, `earth.tides`,
`earth.greenhouse-effect`, one primary weight 1. It requires completed `reel_imports` facts matching
the frozen approved **run ID, script, media digest and size**, exact revision and import provenance.
The import-completion trigger runs after its import row exists in the same admission transaction;
a failed import leaves no projection. Synthetic imports and arbitrary editorial explanation-ID
lookalikes stay unknown. New generated Scroll attribution uses the private producer completion hook (`0015` + `0016`):
it requires actual same-scope writer closure/accounting and the exact published job, admitted
revision and matching model provenance. Fixture/foreign/incomplete authority stays unknown. The
same hook then admits the recipe's facet coverage (see Scroll coverage above).
Historical reconciliation remains deferred until a separate completed-run attestation port exists. No title-derived
concepts, invented semantic variety or personal-activity-derived topics exist. Part and related edges exist only
where the library plan declares them (see "Library series and related moves").

Discovery retrieves an indexed union of topic matches (max 40), text matches (max 30) and a rotating sample of the
general eligible inventory (max 100), deduplicates to<=100 current admitted candidates before scoring and
applies declared languages/formats plus exact Scroll capability negotiation/Reel document support.
It has no history traversal, embeddings or provider wait. Unknown-attribution inventory remains
eligible for unconstrained discovery.

### Facts remembered of stored documents

Status: implemented, CI-tested against real PostgreSQL. Related: #1069.

Retrieval and a place's read look at up to 100 Scrolls and need only a few facts of each document. `adapters/revision-facts.ts`
derives them once and remembers them for the life of the process, so a later read fetches no document it has seen:

| Remembered | Kept | Used by |
| --- | --- | --- |
| Which clients can be given the document (its schema and picture kinds, or that it does not parse) and its traits | 2,000 revisions, 1 to 3 KiB each | `readDiscoveryCandidates`, the exact reads |
| The Scroll's coverage target (hashes and reading units, from the document and its provenance) | 1,000 revisions, about 3 KiB each | `readRegionEncounterCandidates` |

- **What makes an entry invalid: nothing.** It holds only what follows from the stored document and provenance of one revision, which
  every writer inserts once and none updates. Its name is the asset, the revision, the document hash and the moment of admission; past the
  limit the oldest entry goes, and a deploy starts empty. So never update a stored `document` or `provenance` by hand: write a new
  revision. No database rule refuses such an update, and a running process would not notice it.
- **`reading_facts` is not a source.** An import refreshes that column in place (`refreshReadingFacts`), so derive from the document.
- **What is never remembered:** whether a revision may be read (withdrawn, held, retired, current), its topics, siblings, series and
  coverage head, a client's capabilities, and anything about a person. Every read asks the database for these.
- **Statements.** Both reads send a fixed number of statements, however many Scrolls they look at (`content-read-cost.test.ts`). The
  locks that a selection takes (`lockRegionEncounterCandidates`, `lockCurrentEncounters`) still read each chosen revision under its lock.

### Retrieval lanes

Status: implemented, CI-tested against real PostgreSQL. Related: #674, D-408. No lane is ordered by asset id.

- **Order within a lane.** Each revision of the projection has a stable random key, `content.discovery_revisions.serve_rand`
  in [0, 1) (migration 0109, default `random()`, so every older and newer writer fills it; index
  `discovery_serve_rand_idx`). A lane reads its revisions in that order from a cursor. The cursor is a point of the key range
  derived from the `rotation` of the query (a decision's seed): it varies per decision, is the same for the same seed and is the
  beginning when there is no seed. The general lane is two index range scans (from the cursor to the end, and from the start
  up to the cursor), so a library of any size is read a slice at a time and the same lowest 100 assets are never every
  person's sample.
- **Topic lane.** Only primary and supporting attributions count, primary first, then the random order; a mention that is only
  incidental never takes a slot or ranks as the topic. The lane reads the revisions of the named topics (at most 16, the bound
  of `topicIds`) and is bounded by what those topics hold.
- **Unseen first (policy v2).** A query may carry `unseenFirst: { metUnitIds }` and `alwaysUnits`. `metUnitIds` is data: the
  explanation units the caller's owner of the person's history says the person has met (Experience: an activated exposure of the
  unit, in either format), a bounded array (at most `UNSEEN_FIRST_MAX_UNITS` = 1000 non-empty ids of at most 160 characters,
  otherwise `UNSEEN_FIRST_INVALID`). Content binds it as one array parameter and orders its own rows with
  `r.explanation_unit_id <> all($n::text[])`; it reads no personal table and runs no text a caller wrote. Every lane is read
  twice, with the list and without, and the unseen rows of every lane (those whose unit is not in the list) come before any other
  row (topic lane first, then text, then general), with the rest filling the cap, so nothing is left out and the last resort keeps
  its material. `alwaysUnits` (at most 4, the source's own) come before all of them, so the source's format twin is found. Each
  lane's index scan stops at its limit, so the list is compared only with the rows read; `<> all` measured faster than an
  `unnest` anti-join. Past the bound a heavier reader's oldest met units are not in the list and so sort as unseen here; the
  Composer's own `encountered` exclusion still filters the final pick. Without `unseenFirst` the read is exactly the plain one. A
  region read (`readRegionEncounterCandidates`) takes the same `unseenFirst` and only orders the place's bindings (unseen first,
  then by asset id): a region is a place the person chose, its read is the place's own bindings (up to 100, `hasMore` beyond), and
  an `expected` encounter is read whatever the list says.
- **Text lane.** Only when the query carries `text`, which only a person's own words supply. Retrieval never searches a source's
  title and summary. The match is a plain-text AND, as before.
- **Named lanes (policy v3, D-420).** A query may carry `lanes: { continueTopicIds, plannedUnitIds }`, data the caller read from the
  person's long-term interest (Personal Context over Evidence's top-K index: at most 64 topic ids, strongest first, and at most 12
  explanation units a valid Planner opportunity names; anything else is refused, `DISCOVERY_LANES_INVALID`). The read is then the lanes
  below instead of the topic, text and general lanes, each with its own quota (`DISCOVERY_LANE_QUOTAS`: source 20, planned 6, continue 28, adjacent 12, which are 66 together, and the text
  lane's 20 that a subject move never asks for; `explore` is last and takes the rest of the cap of 100, at least 34), ordered by lane priority and, within a lane, by the stable
  random key from the cursor; a candidate read by several lanes keeps the first lane, and every candidate carries it (`lane`, not part of the
  catalogue watermark). `source`: the source's topics, primary before supporting. `planned`: the named units. `text`: as above. `continue`:
  a capped window (`continuePerTopic`, 6) of each of the person's top topics, read as two index range scans of `encounter_topics_rand_idx` (migration 0121: `encounter_topics.serve_rand`, a stable random key per topic attribution set by a trigger, index `(topic_id, serve_rand)`) from the cursor, so the cost of a topic is its window and not its size, however many topics there are and however large the library is (measured: 20,000 assets, 32 topics, 5 ms against 268 ms for reading every eligible asset of the topics); candidates rank by the strongest topic they are about, at most five of any one catalogue system, so one
  loved system cannot take the lane (a topic the catalogue does not hold is its own stratum). `adjacent`: the other topics of the systems of the
  source's topics (`siblingTopicIds`, from the catalogue release; never the source's own topic). `explore`: two index range scans of `serve_rand` from the
  cursor (120 rows each side), each row put in the system of its heaviest primary topic and taken round-robin (the first of every system, then the
  second of every system, and so on), so a person with no history and no source still gets a full read. The unseen-first bands of D-408 apply to every lane (every lane is read twice, with the list and without, and the unseen of every
  lane come before any other row), as does `alwaysUnits`. Without `lanes` the read is exactly the one above, so v0 to v2 retrieve as before. The
  caller hands `lanes` the one `CatalogueSnapshot` it read for the decision (D-419): the strata of `continue` (the system of each top topic,
  `systemOf`) and `explore` (`topicSystemPairs`, the servable topics of the release with their systems, passed to SQL as two parallel arrays)
  and the topics of `adjacent` (`siblingTopicIds`) all come from it, so retrieval and the systems frozen into the decision's snapshot are of
  the same release. Only servable, active topics are listed: a topic still waiting for supply and a retired topic are in no stratum and no
  sibling list (a candidate whose lead topic is one is its own stratum, like a topic the catalogue does not hold). A `lanes` without a
  catalogue is refused (`DISCOVERY_LANES_INVALID`).
- **No replay impact.** A stored decision freezes its candidates, so the order and sample retrieval reads change what future
  snapshots hold and never how a stored decision replays.
- **Composer's use.** `readVerticalCandidates` passes the decision seed as `rotation` and always reads some candidates of the
  format the person is not in (`OTHER_FORMAT_RESERVE`), so policy v2 can give format stickiness way to an unseen Scroll. The exact read negotiates the specified stored revision and
checks current admission; it never substitutes the asset's current revision. Snapshot watermarks
hash immutable bytes plus bounded attribution/sibling/series facts. Current eligibility must be
rechecked by future activation; a read does not reserve publication or grant activation authority.

Existing format siblings use real explanation identity and current admitted revision, distinct
from explicit series/related links. Sibling references and continuity facts alone are not
rendering/activation authority: the consumer must exact-read the target with capabilities. A
continuity read returns at most 3 active exact links and omits withdrawn endpoints. Expected link,
source, target and optional link revision must all still match on resolution.

`admitContinuity` is an operator/admission capability requiring the existing `AdmissionTx`; no
consumer input invokes it. A single shared metadata advisory lock serializes bounded batches,
with no personal root acquisition or external wait. It validates real supplied authority refs,
exact admitted revisions, unique units/slots and declared adjacent parts within the same series
revision. A series revision is a complete immutable unit manifest: replay cannot extend/reduce it,
and one immutable asset revision cannot acquire conflicting series identities. Historical
versions remain retained; only explicit active links authorize continuation, never ordinal inference. Related edges cannot masquerade as series, format twins cannot masquerade as another
explanation, and contradictory immutable link replay refuses. There are no runtime relationship
fixtures. Missing authorized facts remain unknown/unavailable.

### Library series and related moves

Status: implemented, CI-tested against real PostgreSQL, browser-checked locally (D-059).

`domain/library/continuity.ts` declares, by recipe key, the series of the library (ordered parts on one
planet, each building on the one before) and the related perspectives. `content admit-continuity
[--dry-run]` (`adapters/library-continuity.ts`, planning in `application/plan-library-continuity.ts`) resolves
each key to the Scroll revision admitted now and calls `admitContinuity` under the fixed authority
`library-plan.continuity.v1`. One transaction per series (its manifest and its previous/next links), one for
all related moves. It writes `content.series_units` and `content.continuity_links` only.

- A series with any part unpublished is skipped whole, because a series revision is a complete manifest.
  A related move with an unpublished end is skipped. Both are listed in the result.
- Idempotent: a link the store holds exactly (same target, relation and strength) is left alone, and link
  ids are derived from their content, so a repeated or concurrent run is the same link, not a conflict.
- A changed declaration, or a Scroll republished as a new revision, gets a new series revision (units
  differ) and, in any slot now held by a different link, a replacement with a new id and the next link
  revision. The old rows stay as inactive history; an older revision keeps its own links.
- The API carries no series total, so a client shows "Part 2", never "Part 2 of 3".
- Each source revision has one related slot (the active slot is unique per source and direction), so a
  recipe is the source of at most one related move.

Saved metadata joins<=100 exact references in one batch, preserves original revisions and reports
available/corrected/withdrawn. Only corrected includes a different current revision; withdrawn or
missing content exposes no title or replacement. This is hydration, not a Saved mutation/API.

Migration rollout is additive; existing processes ignore the projection. The three existing-table
indexes use the transactional migrator with 5-second lock/60-second statement timeouts against the
small admitted inventory; larger rollout requires a separately reviewed concurrent-index plan.
No previously registered SQL/hash changes. `0015` must be reconciled before deploying 16+ to dev.
CI fixtures exercise metadata/authority facts, not actual approved media bytes or runtime journeys.

`ReadEncounterAttribution(scope, exactRef)` is a backend-only historical metadata capability for
an already validated owned activated encounter. It returns exact immutable explanation identity,
real topic/facet attribution and metadata watermark/version, including retained withdrawn revisions.
It returns no document, provenance or render authority. Missing metadata remains unknown. New
offers and activations must separately use current `ReadExactEncounter` capability/admission checks;
this historical read never authorises opening withdrawn content.

## Encounter traits and play level (D-192, D-193)

Status: implemented, unit-tested; read on real PostgreSQL by the play-wall integration test. Not yet run on dev.

Every candidate that discovery reads carries `traits`, derived from the stored document of its revision on read
(`domain/traits.ts`) and remembered per revision (see *Facts remembered of stored documents*). A revision is immutable, so nothing is stored and nothing can drift:

- `playLevel`: `plain` (every v1 Scroll, every Reel, and a v2 Scroll with no stage and no call), `stage` (a stage, or a
  single call) or `game` (at least two calls, one of them the Final call). It is a fact of the document and the same
  for every reader.
- `readingMinutes`: counted from the words of a `scroll-document.v4`, and from the document's own measures for the older formats.
- `seriesTotal`: the parts of the Scroll's series, counted from `content.series_units` and never declared (D-059).

Composer ranks by `playLevel` (Format per play level, exploration per play level) and describes the rest to Jev
(`jev.3`). None of it says what any reader did: which option anyone picked, whether it was right, sparks and tiers are
play results and stay in `play` (D-063).

`ReadPlayLevel` (token `READ_PLAY_LEVEL`) gives Evidence the level of one exact revision when it counts a reading:
`plain` for a Reel, for a revision that does not exist and for one the review gate holds. Shared content only; no lock.

## Binding a request to the current head of an encounter

Status: implemented, CI-tested against real PostgreSQL. Related: #239.

`LOCK_CURRENT_ENCOUNTERS` is a separate public authority port; existing historical
`ReadExactEncounter` and discovery/open semantics remain unchanged. Inside a caller's already
locked personal scope it locks at most 101 exact references' asset rows SHARE in UUID order,
then checks current head, admission and capabilities. Missing/withdrawn/corrected/unsupported
references provide no encounter. Locks remain to commit, so Supply cannot bind a stale ready
head while withdrawal passes it. Content admission never acquires a personal root.

Migration `0024` adds Content-owned `availability_revision` and `availability_changed_at` to
`assets`, with a trigger increment only for actual status/current-revision changes. The existing
asset revision cannot distinguish withdrawal then re-admission of identical bytes. The positive
integer counter fails closed on overflow; no-op/counter-only edits preserve both fields. The port
returns these public availability facts so readonly Supply status can monotonically invalidate
and restore its exact one-time binding. It writes no personal state/hint; global changes require
fresh resource reads. No new rights class is inferred beyond the existing shared admitted model.

## Keep position targets

Status: implemented, CI-tested against real PostgreSQL. Related: #246.

`LOCK_KEEP_POSITION_TARGET(scope, owner, ref)` is a minimized Content read inside
an already open own `PersonalScopeTx`. The production caller must first acquire
Identity's actual same-transaction `FENCE_OWN_ACCOUNT` and check exact Saved
membership, in that order. `owner` is its fresh `AccountAccess` result: plain
context **does not certify a held lock**, and must never be copied/cached as an
authorization capability. This port checks the account actor and exact owner
account/universe/epoch binding and uses `transactionOf(scope)` to reject closed
transactions. Identity/account-gate enforcement and membership remain the owning
consumer's responsibilities; no new fence, lifecycle or ownership bypass exists.

After validating the existing strict `KeepAssetRefSchema`, Content takes SHARE
on the one asset and separately re-reads current head/status after any wait.
The lock remains held until transaction end. Missing, withdrawn, corrected,
missing revision, unsupported or malformed documents all return `undefined`.
The exact stored Scroll is parsed by canonical stored admission validation,
including integrity/measures/bounds; its asset/revision and stored digest must
match. Only canonical **top-level** block IDs leave the adapter; disclosure
children never become parent anchors. Canonical document limits bound the list.
Reel uses the same exact immutable document/media-key binding as the existing
media-access port and canonical `ReelDocumentSchema`; only that document's actual
validated `durationMs` leaves, never derived reading estimates. Existing codec
limits are inherited from its validator, with no copied universal 60-second policy.
No media existence/probe/byte-read claim follows from this database-only port.

Output is only `{kind:'scroll', topLevelBlockIds}` or `{kind:'reel', durationMs}`.
No document, metadata, provenance, media key/URL, source, topics, exposure,
capabilities or private position are returned. No external I/O, jobs, Evidence,
mutation or rendering grant occurs. This implements no Keep storage/HTTP/client
or selective privacy clearing. Existing Content readers/mutators are unchanged.
`keep-position-target.test.ts` uses synthetic real-PostgreSQL fixtures in Actions
for both SHARE/mutation orderings, post-wait refusal, minimized canonical facts,
bindings, unsupported data and rollback; no live Keep journey is claimed.

`ReadSavedPageMetadata` is the bounded private-library consumer port for at most 100
already-authorized Saved refs. It shares the existing metadata query and returns
actual asset kind even when withdrawn metadata is absent. It neither infers kind
from a title nor opens/authorizes withdrawn content. A missing/invalid actual
kind is an invariant failure; no placeholder kind is fabricated. Legacy
`ReadSavedMetadata` retains its original shape. Experience calls only this public
port, never Content tables directly. No renderer, document admission, peer state,
encounter, activity or provider work results from these list reads.

### Region candidate projection (U04)

`content.region_bindings` is a shared derived lookup owned by Content, maintained atomically by the coverage-head trigger for admission, correction and retraction. The `(topic_id, facet_id, asset_id, asset_revision)` key supports an exact canonical Region query with 100 hydrated candidates and one key-only lookahead; an explicitly displayed asset is looked up directly. The 100 are read together; each result is still checked on its own for its current admitted Scroll revision, complete canonical mapping/document/provenance and render capabilities. There is no topic-label, global-pool or model fallback. Generated Scrolls reach this lookup through the recipe coverage admitted at publication.

`contentRegionStores` concretely inventories this shared projection: at most 16 bindings per mapping head, retained with immutable coverage history, no account/universe dependency, preserved by full and selective personal erasure. It is not personal state or admission authority. Up to three actual decision candidates are fenced under current Content asset/head SHARE locks through the personal commit.

## Reels from Cutroom (D-041)

Related: #240.

Status: **implemented**, exercised against a labelled fake Cutroom and a disposable pool in CI.
**Not yet runtime-verified**: no real order has been placed through it. The operator runbook is
`docs/v2/operations/cutroom-and-spend.md`.

A Reel script is a JSON file in `approved/reels/`, approved in Git and shipped with the release. It
names the library recipe whose Scroll is its twin, and every claim rests on that Scroll at one
revision. The worker's `reel` operator commands (`apps/worker/src/reel-operator.ts`) take it from
there:

| Command                                        | What it does                                                                               | Spends money      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------- |
| `reel check`                                   | The product's own script checks and the repetition rule, offline                           | No                |
| `reel order --until plan`                      | A rehearsal: Cutroom plans the Reel and says what it would cost                            | No                |
| `reel order --until video`                     | Needs a finished rehearsal; claims 75 cents in the shared pool, then sends one request     | Up to 75 cents    |
| `reel follow`                                  | Reads Cutroom's runs, records how the request ended, settles the claim, publishes the Reel | No                |
| `reel receive`                                 | Publishes a Reel another world already paid for                                            | No                |
| `reel status`, `reel write-off`, `reel settle` | Read the state, give up an uncertain attempt, close a held claim                           | No                |

How it keeps its promises:

- **Claim before order.** A paid attempt cannot leave `reserved` without a pool claim; the table's own
  check refuses it. The pool counts the whole ceiling until the request is settled at its real cost.
- **The ceiling is always 75.** Cutroom stops a run that reaches its ceiling after it was paid for, so a
  lower ceiling only risks paying for no Reel. `order` refuses any other ceiling, a paid order without a
  finished rehearsal of the same script, and a plan whose estimate plus 20 cents passes 75.
- **The order keeps its script.** `content.reel_orders.script_json` is the exact approved script the order
  was made from, so `follow` never depends on the file that ships later. A new order under the same name
  waits until an earlier one, made from different content, has ended.
- **One send, never a resend.** The exact bytes are stored before sending and a dispatch intent is
  committed first. A POST whose outcome is unknown is only looked up by request id; a run that exists is
  adopted, and nothing is ever sent twice. A retry is a new take, which is a new request id.
- **Settle once, at the real cost.** A request is finished only when its last run has finished and
  Cutroom is not continuing it; the cost is the sum over the chain (an original and at most one
  automatic continuation). A completed Reel is published first and settled after, so an import that
  fails keeps its claim open at the whole ceiling.
- **Receive costs nothing.** The second world rebuilds the request from the same script, checks it byte
  for byte against the pool's record, and publishes the same Reel. It never claims, sends or settles.
- **The twin.** The Reel is admitted with the Scroll's explanation unit and planet, so Explore offers the
  format switch between them. Its coverage is decided in the same transaction (see Reel coverage above) and the
  publication result says whether it was `admitted` or why not. It carries the engine's own record, labelled "engine-attested, not
  independent".

Layers: `domain/reel/` holds the pure rules (script checks, fingerprints, request compiler, chain fold
and record check); `application/reel/` the use cases and their ports; `adapters/reel/` the ledger, pool,
Cutroom HTTP client, media install and publication. Tables: `content.reel_orders`,
`content.reel_attempts`, `content.reel_imports`, `content.media_objects`. There are no jobs and no
notices: every step is an operator command. Lock order: none is held across a call; each ledger move is
one statement, and publication takes the per-asset advisory lock. Erasure: shared public, preserved
(`contentReelStores`, checked against the real schema).

Failure and recovery: every command can be run again. A crash after the claim resumes at the dispatch;
after the intent, the attempt is reconciled by lookup; after the POST, `follow` continues. Anything that
is not ready (Cutroom down, the pool unreachable, the video not readable yet, the Scroll not published
here yet) is reported with a code and changes nothing.

Related: `docs/v2/decisions/D-041.md`, `docs/v2/carried-forward-facts.md` CF-60 to CF-66, `ops/pool/README.md`.

## Reels from cutroom-v2 (#911, #912, #906, D-459, D-464 to D-474)

Status: **implemented** against a fake cutroom-v2 with the real routes and rules, and over every test cut (every `reel.mp4` of the copy) in a local-only suite.
**Not yet runtime-verified** against the real engine. It sits beside the Cutroom path above and imports nothing of `adapters/reel/*` or
`adapters/cutroom/wire-v1` (they are removed later, D-469). `order` and `resend` (#912) send the one POST that spends (runbook `docs/v2/operations/cutroom-v2-reels.md`); the rest follow, copy and
publish a job that exists. The worker's `cutroom2` operator commands (`apps/worker/src/cutroom2-operator.ts`) are:

| Command                                       | What it does                                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `cutroom2 order --recipe <key> [--research] [--template]` | Orders one Reel for the recipe's twin Scroll: the twin's claims as facts (documented or synthesis, 3 to 48, else `too_few_facts`; 6 before D-519), `seconds` 45, `max_seconds` 119. Stores the exact request bytes, then sends one POST. Refuses `engine_busy` while another attempt is dispatched, running or unknown, `in_progress`, `already_published` |
| `cutroom2 resend --attempt`                    | For an `unknown` attempt: looks the request up by id; a job found is adopted, `not found` sends the stored bytes again under the same request id |
| `cutroom2 follow --recipe <key> \| --attempt` | Looks up a request that may have been sent (by its request id), reads the job, records its end, cost and verdict, then imports and publishes an approved cut. `--wait-seconds` polls every 20 s |
| `cutroom2 import --attempt`                   | Copies the selected cut over HTTP into the media store, checks its size and hash against the result, probes it       |
| `cutroom2 publish --attempt`                  | Admits the imported cut as a Reel in one transaction                                                                 |
| `cutroom2 status`                             | Every order and attempt with state, cost, verdict, Reel and codes, and the total cost; no request bytes, no result text |
| `cutroom2 write-off --attempt --reason`       | Lets go of an `unknown` attempt, with who and why; proves nothing about the engine                                   |
| `cutroom2 adopt-test --job [--recipe]`        | CI and local only: takes a test cut in as a fixture (D-467)                                                          |

The operator page `/operator/reels` (#913, `adapters/cutroom-v2/operator-orders.ts`, port `OPERATOR_REEL_ORDERS`) reads the same two tables, read-only: the newest 200 orders with the twin's title and up to 50 attempts each, and the total cost. It carries no request text, facts, job address or file path, and answers `not_operator` (a 404 at the route) outside an operator world.

Settings: `readCutroomV2Config` (`KS_WORLD`, `DATABASE_URL`, `KS_MEDIA_ROOT`, `KS_FFPROBE_PATH`, `KS_CUTROOM_V2_URL` on loopback http,
`KS_CUTROOM_V2_TOKEN` sent only as the Bearer token). Output is one JSON line; exit 0 done or under way, 2 refused or not ready, 1 failure.

- **Ledger** (`0130_cutroom_v2_reels`): `content.cutroom_v2_orders` (one for each twin revision and kind; it freezes the facts and the
  request text) and `content.cutroom_v2_attempts` (one request, or one adopted test cut). States `reserved -> dispatched ->
  accepted | refused | unknown`, `unknown -> accepted | written_off`. The job's status, the result as it came (<= 256 KB as it came, with its hash; the table's limit is 1 MiB because jsonb writes numbers out in full, and a result too large for the ledger or the provenance closes as `result_too_large` instead of failing on every try),
  the engine's verdict, the cost (written once, no pool; the event `content.cutroom_v2_job_finished` carries it), the copied file and the
  published Reel are recorded on the attempt, each once. A failed job has no result and no cost: `cost_not_reported`. Triggers refuse a
  delete, a changed identity, a move backwards and a changed value that was set; the fixture fence of 0014 refuses a fixture outside a
  `ks_it_*` or `knowscroll_fixture_*` database. The copied file is a `content.media_objects` row and the import a `content.reel_imports`
  row (`run_id` = the attempt's id, `script_name` `cutroom-v2`), so media grants need no change. Erasure: shared public, preserved
  (`contentCutroomV2Stores`).
- **Only an approved cut is published** (D-466). The checks are pure (`domain/cutroom-v2/check.ts`) and any finding refuses for good:
  the contract, the job and request ids, `status` done, `approved` true and no blocking fails; the fact sheet is a non-empty subset of the one sent
  (each non-derived fact is a sent one, same id and text, source `supplied`, once; research aside); every shot's fact ids are in the result; shots number 1..N, tile the film within 0.05 s and each has a line with a
  speaker and text inside it; the file's size and hash equal `mp4`, ffprobe finds the Reel profile (9:16, H.264 and AAC, 20 to 120 s,
  30 or 24 fps, streamable, <= 64 MiB) and agrees with `mp4` and `film_s`. What the result itself says is over 64 MiB or outside 20 to
  120 s is refused before anything is copied (`media_size`, `media_profile_refused`). A refused cut is kept in the ledger and nothing is
  deleted.
- **A unit has one Reel** (D-470). The first approved cut is revision 1 of a new asset in the twin's explanation unit and planet; a later
  approved job for the unit is revision n+1 of the same asset (`assets.revision` moves). The Reel and its twin Scroll are then the
  switch Explore offers. The publish transaction holds the advisory locks of the unit and of the Reel, rechecks that the twin is still
  the Scroll's current, released, factual document v3 (else the cut is **held**, `twin_changed`, and the next `follow` tries again), and
  publishes the same attempt once (`reel_imports.run_id` is the attempt's id). The media is installed first; no file, network or probe
  work is inside a transaction.
- **A research Reel** gets a unit of its own, `cutroom-v2-research-<order id>` (the ledger names it and a table check enforces it), in the twin's planet, no region and no coverage
  (D-465, `coverage_code` `research_reel`).
- **What a reader sees** (D-472): the title is the engine's, the summary its answer, then a "Credits:" paragraph with the licence lines of
  the cut's `CREDITS.md` when it has any (`domain/cutroom-v2/document.ts`). The document says `truthLabel: generated`, captions burned
  in. The provenance is `reel-provenance.v2` with the engine's whole result and the label "engine-attested, not independent". Coverage
  is rule `reel-recipe-coverage.v2` (see Reel coverage above), decided in the same transaction.
- **Test cuts** (D-467). The cuts of old runs (read-only copy, never in Git) have no request id and no verdict a person gave.
  `adopt-test` takes one in as a fixture order and an `adopted` attempt, only in worlds `ci` and `local` and a database named for tests.
  `follow` records its `approved` and ignores it, accepts a result with no request id, does not hold the fact sheet to an order's (the
  order only stands for the cut), titles the Reel "[Test cut] ...", marks the document and provenance `fixture` and `testMaterial`, and
  decides no coverage. With `--recipe` the cut joins that local Scroll's unit and planet (so the Reel/Scroll switch shows locally);
  without it the unit is `test-cut-<job>` and it has no planet. The fake server (`tests/integration/support/fake-cutroom-v2.ts`,
  `pnpm --filter @knowscroll/integration-tests serve-test-cuts --runs <dir> --port 8798`) serves every cut of a folder as the job
  `<run>--cut<n>` with a result built from that cut's `plan.json`, `timeline.json`, `run.json` and `CREDITS.md`. The local-only suite
  `cutroom-v2-test-cuts.local.test.ts` (set `KS_TEST_CUTS_DIR`) adopts and imports them all and prints a table.

- **Ordering** (D-473). The order freezes the twin's claims (`twinFacts`: documented or synthesis, in provenance order; a claim the engine cannot take as it is, such as one over 600 characters, is left out, never cut) and the request text (`title. dek`). The attempt stores the exact POST bytes and is committed `reserved`, then `dispatched`, before the one POST (10 s timeout, no retry, outside any transaction). 202 or 200-existing is `accepted`; 409 and other 4xx are `refused` with a code; a timeout, a dropped connection or a 5xx is `unknown`. `follow` leaves a `dispatched` attempt younger than the POST timeout plus 20 s alone (`dispatch_in_progress`), so it cannot race an `order`; an older one is an `unknown` `intent_without_answer`. `resend` always looks the request up first and sends the stored bytes only after a 404. One request at a time is the database's rule (0131, a partial unique index: at most one sent attempt dispatched, unknown or accepted-and-running), so two operators ordering at once, for any recipes, cannot both send; the loser gets `engine_busy` (the read before is only the polite answer). Reserving takes exactly the next take the guard saw, so two operators ordering the same recipe cannot make two attempts.

- **Two public ports for Rooms' "Make it a Reel"** (#966, D-500). `READ_REEL_FOR_SCROLL` (`adapters/reel-for-scroll.ts`, `ReadReelForScroll`) answers, for one library Scroll in the caller's transaction, `recipeKey` (null unless a Reel can be ordered from it: the Scroll is an admitted, served Scroll with a library recipe, the revision named not held at the review gate, and its twin has at least 3 facts, 6 before D-519) and `releasedReel` (the admitted, served Reel of the same unit, if there is one). It reads shared content and records nothing. `ORDER_REEL_FOR_RECIPE` (`application/cutroom-v2/reel-orders.ts`, `makeReelOrders`) is `order(recipeKey)`, `follow(attemptId)` and `followOpen()` as closed answers: `placed`, `in_progress`, `already_published`, `busy`, `engine_down`, `refused`, `held` and `failed_today` for an order (the recipe's last attempt ended today after the engine had finished its job and has no Reel: nothing is sent until the next UTC day); `running`, `published`, `failed` (with `engineRan`: the engine had finished its job, so it was paid for) and `waiting` for a follow. `followOpen` looks at the one sent attempt the ledger holds in flight, whoever ordered it, so nothing is left holding the engine with nobody looking. It reuses the operator's `makeOrder` and `makeFollow` unchanged, so the checks, the ledger, the one job at a time in the world, and the copy, check and publication are the same, and no request byte, job id or result text leaves it. **The worker may now order.** Until now only the operator's `cutroom2 order` spent. Rooms' feed job (`rooms.reel-feed`) orders the oldest queued Reel from rooms through this port, so its Reels share the ledger with the operator's. The port is bound by the worker alone (`reelOrderProviders`), only where it holds `KS_CUTROOM_V2_URL` and `KS_CUTROOM_V2_TOKEN`; elsewhere it is `null`, and the API never holds the token.

Layers: `domain/cutroom-v2/` (result, checks, provenance, summary), `application/cutroom-v2/` (ports and the commands),
`adapters/cutroom-v2/` (ledger, HTTP client, media, publisher, the world's recipe and twin, composition).

Related: `docs/v2/decisions/` D-459 to D-474, D-486 and D-500 (Reels from rooms).

## Shareable content for Social (D-042)

Status: implemented, CI-tested against real PostgreSQL. Related: #242.

Social shows a Reel or Scroll as a card in a conversation and on the share landing. It reads the card's public
metadata through two read ports in `public.ts`, never through Content's tables.

| Port | Where it runs | Used for |
| --- | --- | --- |
| `READ_SHAREABLE_CONTENT` (`readShareableContent(scope, refs)`) | inside the caller's personal or shared transaction | cards in a conversation, validating a send |
| `READ_PUBLIC_CONTENT` (`makeReadPublicContent(db)`) | its own short read on the pool, no personal scope | the public link preview and the landing page |

For each requested `(assetId, assetRevision)` the read returns one of:

- `available`: the asset is admitted and that revision is current: title, kind, a short summary, language.
- `corrected`: the asset is admitted and a newer revision is current; it carries the current revision's metadata too,
  so a card can offer the revised version.
- `unavailable`: unknown, withdrawn, an unknown revision, or a revision with no published summary. No reason is given.

It reads only the asset's status and kind, each revision's title and language, and the discovery summary. It never reads the
document, a reading fact or any personal state, and it creates no evidence. One SQL statement serves up to 100 refs.
*Implemented.*

## The library's prose for a room's residents (v3 R-5, D-176)

Status: implemented, CI-tested against real PostgreSQL. Not runtime-verified on dev.

Rooms reads the library's own words for its residents' finds and answers. It reads them through ports in `public.ts`
(`libraryPassageProviders`, built over the pool, no personal scope), never through Content's tables.

| Port | Answers |
| --- | --- |
| `READ_LIBRARY_PASSAGES` (`makeReadLibraryPassages(db)(topic, limit, only?)`) | The current revision of each admitted library Scroll whose **primary** encounter topic falls under a room's topic (a system covers every planet of it), with its title, summary and prose blocks. At most 100, by asset ID. With `only` (an exact asset and revision) it answers for that one Scroll alone, however many others the topic has |

A block is a paragraph of a v1 document, or one stop's paragraph and line blocks joined by a space for a v2 document (its `blockId`
is the stop's ID). A Scroll held or rejected by the review gate, withdrawn, or made for a thread (D-049) is never returned. Reads
only; no evidence, no personal state. *Implemented.*

A room's Watch together (v3 R-10, D-256) reads the library **Reels** under a topic through its own port, `READ_LIBRARY_REELS` (`readLibraryReels(scope, topic, limit, only?)`, in `contentProviders`, inside the caller's transaction): the current revision of each admitted `reel-document.v1` whose primary encounter topic is the topic (the same rule that places a Scroll under one: a system covers its planets), not a fixture, not under review and with a stored length, by title, at most 50. With `only` it checks one Reel. It gives the Reel, its title and its length and nothing else; a Reel is opened only by a person's own device, through the ordinary exposure. Reads only. *Implemented.*

## Thread sequences and snippet anchors (#243, D-046)

Social threads read three things from Content through `public.ts`, never through its tables. None creates evidence.

| Port | Where it runs | Used for |
| --- | --- | --- |
| `READ_CONTENT_SEQUENCE` (`readContentSequence(scope, root)`), `READ_CONTENT_SEQUENCES` (`readContentSequences(scope, roots)`, each root's answer in the order asked) | inside the caller's shared transaction | the episodes of a thread: the declared series (`series_units`, latest series revision) that contains the root revision, by part, else the root alone; each unit says `ready`, `corrected` or `unavailable` |
| `VALIDATE_SNIPPET_ANCHOR` (`validateSnippetAnchor(scope, target, anchor)`) | inside the caller's shared transaction | send: the target is the current admitted revision; a Reel range is at least a second and inside the duration; a passage has a stable block, a valid text range and the quote hash; a block has its id, type and version and a settings snapshot that scroll-model accepts, with personal values only if confirmed |
| `RESOLVE_SNIPPET_ANCHOR` (`resolveSnippetAnchor(scope, stored)`) | inside the caller's shared transaction | open: the same anchor while the revision is current; a Scroll anchor re-pointed through `deriveAnchorMap` and `repointLocator` (`mapped`, with settings reset when the block changed); `changed` for a corrected Reel or a passage that is gone; `unavailable` when withdrawn |

Validation returns the quote, the block label and the settings in words, which Social stores with the message. Resolution
reads the document only to find the block; it returns the quote, label and description for the revision it points at.
Reel ranges have no time mapping between revisions, so a corrected Reel is never played from an old range.
The pure rules (`domain/snippets.ts`) are `reelRangeHolds` and the snippet grammar. *Implemented; runtime-verified locally
with a real Reel and two Scrolls, not on dev.*

## Made-to-order Scrolls for a thread's branches (#244, D-049)

A What if or Another perspective in a thread was produced as a Scroll that belongs to that thread and to no one's map, and "You asked" (a `question` order) made one for a single person.
Content owns the order, the access rule and what is stored; the `scenarios` module decides the branch and Supply the cap. **Nothing writes these Scrolls any more** (#818, D-443): they
are switched off in every world (D-436) and their writer, the v1 one, is deleted. An `order-…` job that reaches production ends as `rejected` with `made_to_order_unavailable`, before any research or request. Orders
and Scrolls already made stay stored, readable and served as before (stage and main still hold some). Made to order must be rebuilt on the document v3 writer before it returns; the product rules of the three modes
are kept in D-443 for that.

| Store | Role |
| --- | --- |
| `content.made_to_order_scrolls` | One row per order: recipe `order-<32 hex of the branch id>`, the asset it will become, mode (`what_if`, `perspective` or `question`), the code-built brief, one to three research pages, the kicker and the framing (the Hypothetical label with its premises, the lens, or factual for an answer). A branch's order holds no person and no words of a member; a `question` order (S-7, D-218) holds the person's own question in its brief until supply's erasure sets it empty. |

| Port (`public.ts`) | Where it runs | Used for |
| --- | --- | --- |
| `RECORD_MADE_TO_ORDER_SCROLL` | inside the caller's personal transaction | record an order (idempotent per order ID); returns its recipe and asset |
| `READ_MADE_TO_ORDER_PRODUCTION` | on the pool | the standing of one order: not started, running, published (asset revision and title), retryable (next take) or stopped |
| `READ_MADE_TO_ORDER_PRODUCTION_IN` | inside the caller's personal transaction | the same standing, for a use case that already holds a transaction (a person's ask waiting on its order): no second connection |
| `READ_SCROLL_QUICK_ANSWER_FACTS` | inside the caller's transaction | for a Quick answer (D-253): the title and the words of the read stops (a document v3's beats) from the start of the exact v2 or v3 revision up to and including the stop the words were selected in, plus that stop's plainer words; never a later stop and never a call; absent for an anchor that is not a read stop or beat, a held or rejected revision, a revision of a withdrawn asset (D-418), or a v1 document |
| `READ_SCROLL_ASK_FACTS` | inside the caller's transaction | for "Ask from here": the title, the words of one stop (or beat) and the questions the Scroll suggests, from the exact immutable v2 or v3 revision; absent for a stop or beat that is not there, a held or rejected revision, a revision of a withdrawn asset (D-418), or a v1 document |
| `READ_SCROLL_SOURCE_PAGES` | inside the caller's transaction | up to three research pages chosen by code for a branch: the provenance sources of the root Scroll, else the same explanation's other Scroll, else the library recipe's pages |
| `READ_SCROLL_EVIDENCE` | inside the caller's transaction | up to 24 claims (passages of public sources) that the root Scroll's provenance records, else the same explanation's other Scroll's: what a what-if's short answer may cite (D-212). Stored text only, under the same review gate as the source pages; nothing is fetched |
| `CHECK_ASSET_AUDIENCE` | Experience and Social, wherever an ID reaches or quotes a Scroll: open, document read, save, like, hide, navigation, the saved list and page, snippets, the data export | given `ReadOn` (the caller's open transaction, or the pool for the lock-free document read) and the IDs, answers the subset the caller may reach; an ordered Scroll is in it only if an ordering module's audience says so: `READ_ORDER_AUDIENCE` (the scenarios module: members of the branch's thread, now) or `READ_ASK_ORDER_AUDIENCE` (the supply module: the person whose own, not cancelled, request made it). Each answers only for the orders it made, and the answers are joined. Any other asset always is |

An ordered Scroll is published with **no topic attribution and no coverage**: it adds no planet, region or lane, is
left out of every discovery candidate read and out of the shareable card read (it reads as unavailable there).
`Open` and `Read document` refuse it (`asset_not_found`, `exposure_not_found`) for anyone outside its thread.
The job, takes and stop rules are a library recipe's, but an order ends at the start of the job; see
`production/README.md` ("Made-to-order Scrolls"). *The reading side is implemented; the writing side is deleted.*

