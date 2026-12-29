# Scroll production

Writer roles belong to content (blueprint §§11, 15). `production/` owns the evidence packaging, the
writer's instructions and checks, the job state and the application of a result.
`infrastructure/research` owns the public HTTP boundary, and the shared reasoning engine keeps
transport, admission and the external attempt ledger.

A `runtime-verified` mark that names a day and a run folder (`dev-check-N`, `room-journey`) was seen on dev on that day. The folders are on the coordinator's machine, not in the repository; `docs/v2/design/fidelity-v3.md` records what the screens looked like.

## Follow a production job

The library operator or Supply commissions a recipe/take. The worker's
[production consumers](../../../../../../apps/worker/src/production-jobs.ts) run only when its
production switch is enabled. [produce.ts](produce.ts) freezes public research, executes the
writer and checks through the reasoning ledger, then stores an admitted result under the
production root. A library result is held until explicit review releases it.

A repeated delivery resumes the same frozen job. A rejected take can permit a later take;
an unknown paid attempt cannot be resent. Public research and model calls happen outside
transactions. Publication, attribution and coverage commit together; a failed commit cannot
publish only part of that state. The operator and worker share this use case.

Run `pnpm --filter @knowscroll/backend exec vitest run src/modules/content/production` from the
root. Hosted integration and installed-release fixtures exercise the database and consumer graph.
Historical real-model observations are recorded separately in Status; this guide is not a new
provider run or deployment check.

## Making a story, `scroll-document.v4` (#1124, D-526)

Status: **implemented**, covered by an integration test on real PostgreSQL with a labelled fixture model (`tests/integration/modules/story-production.test.ts`).
**Not runtime-verified**: no real model has been called through this job.

Every recipe is made this way, and there is no other writer (D-536).

`story/` holds the steps themselves and calls no model. `story-making/` runs them as the `story` arm of the production job:

- `story-steps.ts` asks each question through the harness, as a run of its own. The run is named by the job, the step and what is asked, so
  the ledger gives a kept answer back on a resume. A refusal of the provider is tried once more, and so is an answer that was lost on its way:
  the lost run stays open and on the books, and nothing sends it again. An answer that is no JSON object reaches the step as an empty one, and
  the step mends it in its own words. A drawing is a program, so it is asked for without the harness's frame (`reply: 'words'`). One story asks
  at most `STORY_REQUEST_BOUND` questions.
- `story-stage.ts` decides what a stop means: a spent budget leaves the job open, an answer that may still be on its way ends it as
  `unknown`, a story that cannot be put right rejects the take. A failure of Chrome or of the database ends nothing.
- `story-scroll.ts` makes the document and its evidence. Only cited passages are kept.
- The stills for the check come from `adapters/story-stills.ts`: the pen and the fonts of the app, photographed by a headless Chrome.

A story takes about an hour, so its queue is made for that: a claim holds six hours, and the worker renews it every minute. A worker that
died is noticed after two, and the next delivery goes on. While one delivery works it holds a lock named by the recipe, so a second one, or a
person in a shell, gets `in_progress` and asks nothing. It would otherwise read a question that is still being answered as a lost one.
**Weak:** a worker that is stopped in the middle of a question loses that answer. The next delivery asks it once more. Only when the same question
is lost twice does the job end as `unknown`, and the recipe is stopped until an operator settles it. Every lost answer counts for the daily brake
on failures (five).

The job names the run of the plan that was followed. The evidence names the last answer of every step version, and the ledger has all of them.

## Carrying a finished story in (D-538)

`carrying/` is the operator's `content carry-story <file>`: a story that was finished outside of this world goes into its library, held for review. It asks no model and reads no page.

- `carried-story.ts` is the form of the file and what can be checked of it without a database: the pages are whole and are the recipe's, the words hold no wrong figure, copy or quotation, every picture was judged, the link picture has the right size.
- `carry-story.ts` is one transaction under the locks a job takes: the recipe's session lock (`storyLockOf`), the job's row, the asset. It opens the next take, compiles with `scrollOfStory`, stores with `storeHeld`, and places the story with `placeByRecipe`. A dry run does all of it and rolls it back.
- The evidence says `carried` and the job's receipt says `operator`. Nothing says that a model of this world wrote it.

**Weak:** who made it, and in which steps, is the word of the file. A word that was changed by hand and breaks no rule of code is not noticed; the review is what stands between it and a reader.

## Regeneration (D-197)

`content regenerate --only <keys>` sends the next take of a recipe whose Scroll is served. `store.create` lets a take follow one that was rejected
or whose Scroll was released, never one still held or of unknown outcome. A recipe has three takes to a **production version**, which is the budget:
`SCROLL_PRODUCTION_V4_VERSION` changes when the job's steps change, and the jobs of older versions do not count. `regenerationStanding` and
`planRegeneration` (`domain/library/serving.ts`) are the pure rules.

## The support checker of an answer (S-7b to S-7g, D-250 to D-316)

Status: **implemented**, runtime-verified with labelled CI fixture models on real PostgreSQL. A **Quick answer** (supply) and a **resident's answer in a room** (rooms, D-301) call `askSupportRole` with the strict rules, in one request each, under roles of their own.

- **The check** (`ask-support.ts`, `domain/ask-support.ts`). The role `content.ask-support-check` (`ask-support-check.v5`) is shown the passages an answer cites and the answer's numbered sentences, and no question, brief or stop. The title, the dek, each heading and a callout's title are sentences too and rest on everything the answer cites; every other sentence rests on the passages its own block cites, and a quote may come from any passage the answer cites (D-305). The title, the headings and the callouts' titles are **labels** (`label: true`). It replies `{sentences: [...]}`, one verdict for each sentence in order: `supported` with a quote, `unsupported` with a fixed `kind` and a short problem, or `no_claim`. **What the three mean (D-281):** `supported` is stated by the cited passages, said in other words or directly implied (one plain step; putting two of their statements together counts when it says no more than the two mean); `unsupported` is a fact, figure, cause, comparison or example they neither state nor imply, a wider scope or stronger word than they use, or what they contradict; `no_claim` adds no fact (a transition, a signpost). A join of two statements is supported only when every part is stated. The instructions carry five short invented worked examples, and a test holds that each supported example passes the code rules.
- **Batches (D-267).** A long answer is checked a batch of at most ten sentences at a time (`ASK_SUPPORT_BATCH_SENTENCES`), one request and one run each
  (`askSupportRunId`), in order. A batch carries every passage the whole answer cites (D-305) and keeps its sentences' own numbers. The first
  batch with no usable reply makes the whole check unusable and the later batches are not asked. The harness repairs one unusable reply in the whole
  check, wherever it happens, so an answer costs its batches plus one. An answer of more than four batches (`ASK_SUPPORT_MAX_BATCHES`, 40 sentences) is not checked: `support_check_answer_too_long`, with no request sent.
 
- **What code checks, and what it cannot (D-263, D-265, D-266).** Two kinds of rule. **The shape of the reply** refuses it whole (one harness repair): not valid JSON or cut
  off, a verdict that is not well formed, a sentence skipped, repeated or reordered. **Each verdict is judged on its own sentence**, and a verdict that
  breaks a rule makes *that sentence* `unsupported` (kind `not_stated`, a fixed note, the rule's code kept) while every other verdict stands:
  `quote_too_short` (fewer than three words, letters and numbers count, a dash does not; with an ellipsis, two words in each part),
  `quote_not_in_cited_passages` (the quote is not, word for word, in a passage the answer cites: curly or straight quotes, any dash, non-breaking or
  repeated spaces, case, an ellipsis for words left out and `4,096` for `4096` make no difference; with an ellipsis every part must stand in one sentence of the passage and the words left out must hold no negation), `quote_not_about_sentence` (it must carry at least
  two of the sentence's key words: uncommon words of three letters or more, compared by their first five letters, or all of them when there are fewer; the soft rule of D-306 and D-316, off by default, would take one for a sentence of eight or fewer when the quote has two key words of its own),
  `no_claim_without_ground` and `too_many_no_claim`. `no_claim` has a ground code can see: a question; a title, heading or callout title of at most four words with no figure (a longer one states something and is judged), or the title of a limits callout ("What this does not explain"); a
  plain admission of a gap that is the *whole sentence* (`namesTheGap`, a small fixed list: "The pages do not say...", "This answer cannot tell...", "That detail
  remains unspecified here"; a sentence with a number, or one that goes on after the admission with a semicolon, "but" or a second clause, is judged); or, under the soft rules only (D-307, D-316), a figure-free sentence of eight words or fewer, or a longer one that shares no key word with its
  passages. When more than half the sentences of a request are marked `no_claim` on those last, weakest grounds, those sentences are set aside (a request that is only the end of a longer answer may hold one in any case, D-313).
  The two soft rules are `CheckerRules` (`shortNoClaim`, `oneKeyWordAbout`), off by default, which is the check of v4; they were turned on only for an ask order's check, which is deleted (#818, D-443). A Quick answer and a resident's answer call `askSupportRole` and keep the strict rules, and their checker is not told otherwise (`askSupportInstructions(rules)`, D-316).
  **Whether the quoted words support the sentence is the checker model's judgement**, which code cannot check; it is measured on dev with the replay
  before anything relies on it (D-250, D-252, D-263 to D-267).
- **Version.** `ask-support-check.v5` is the version of the shared role.

## Jobs, takes and who sends them

Production is the `content.produce-scroll` job (`events.ts`), one per **recipe, recipe version and
take**. The payload is IDs only: the recipe key, the version and the take. The queue is `exclusive`:
a second send for the same recipe, version and take is refused while one is queued or running, and a
finished or failed job never blocks a new send. The consumer (`job.ts`, wired in `apps/worker`) runs
`makeProduceScroll` with resume on every delivery, so a redelivery after a crash continues the same
business run and an attempt of unknown outcome is never resent. It runs only on a worker that holds the
production grant (`KS_REASONING_PRODUCTION_ENABLED=1`); otherwise jobs wait in the queue.

A take that ended `asset_conflict` on an asset that is not withdrawn does not count toward the three takes and keeps its number, so take numbers go to six (D-439, migration 0126). Before the research and the writer send anything, the job reads the recipe's asset once (no lock, no transaction held): an asset that is withdrawn or not a Scroll ends the take at once as `rejected` with the `asset_conflict` receipt and no model request, and `publish` still checks under the asset's lock because the asset can change while the writer runs.

Who sends a job:

- **Quartermaster Create** (`modules/supply`): inside a person's request transaction, with priority 10.
- **The operator**: `content produce-library [--only <keys>] [--dry-run]` sends
  the jobs of recipes that need one, at priority 0, and `content production-status` lists every recipe.
  `content produce-scroll --topic <key> [--take n]` runs one job directly through the same use case; it is
  a debugging tool.

A **take** is a new attempt at a recipe at the same recipe version. Take 1 always may start. A rejected
job is final for its take, but take 2 (then 3) may start once every earlier take was rejected. Never after
a published job (except to regenerate a released Scroll, above) or an unknown attempt, and never past three takes. Each take is its own business run with
its own writer run and attempts, so nothing an earlier take sent is sent again. Senders pick the take from
the recipe's standing (`domain/library/serving.ts`): `not_started` takes 1, `running` resumes the latest
take, `retryable` (every take rejected, fewer than three) takes the next one, and `published` and `stopped`
send nothing.

When a daily budget or the provider's quota is used up, the run **pauses**: nothing is sent, the job stays
open at its writer stage and the delivery completes. The next send for the recipe (an operator's library
run, or a person who joins the group: Quartermaster sends the job again on every join) resumes it. A
rejection is a verdict on the answer; a pause is not. Attempts that sent nothing stay in the ledger but
are left out of a published Scroll's lineage, so a Scroll published after a pause is attributed to its
topic and facets like any other. A run that keeps pausing uses up the step's four attempt slots
(`attempts_exhausted`), and then the take is rejected.

A failed research fetch (`dns_timeout`, `request_timeout`, `network_failed`, `http_refused`, or an error that
is not a refusal) is also not a verdict. The job stays at `research`, no take is spent, and the delivery fails
so the queue retries it with its backoff. Only `soft_404`, a refused host or an unusable page ends the take
as rejected.

## The pipeline

```text
operator ─▶ job (research) ─▶ evidence passages ─▶ the steps of the story ─▶ compile ─▶ publish (held)
```

1. **Job.** `makeProduceScroll` reserves one job per `(topic, production version, take)` in
   `content.scroll_production_runs`, then fetches the recipe's public pages by code, never by the
   model, and freezes them on the job.
2. **Evidence** (`evidence.ts`). The frozen page text is cut into passages of 40 to 600 characters
   at sentence ends and numbered `e1`, `e2`, … (at least four). A handle maps to a
   claim ID that hashes the page, passage and span, so a resumed job sees the same evidence and a claim is always a substring of fetched
   research. Decision D-032.
3. **Story** ("Making a story" above).
4. **Publish.** In one transaction under the production root: close the runs, store the
   immutable revision and its private evidence, mark the job published and project the topic.

A person still reads every Scroll before it is served.

## State, locks and recovery

| Stored table | Role | Main query | Lifetime |
|---|---|---|---|
| `content.scroll_production_runs` (0015, 0045, 0050, 0052) | Authoritative, private job: research pages, the authored document and the cited claims once published, code-only outcomes, the revision pointer. States `research`, `writer`, then `published`, `rejected` or `unknown` | Unique `(topic, policy_version, take)` with take 1 to 3, UUID | Nonpersonal public supply; retained for correction, no account erasure |
| `content.asset_revisions` / `asset_provenance` | Immutable admitted consumer bytes / internal evidence and generation lineage | Asset + revision | Shared content; no account erasure |
| `reasoning.production_*` (0013, 0050) | The writer run, every possible paid attempt, and the refused answers kept 30 days for diagnosis | Stable writer run UUID | Harness retention and liability policy |

Lock order: production root → production job row → asset advisory lock → asset rows. Short
transactions freeze or apply data; no model or HTTP wait holds one. Every rejection and the final
write require their expected stage under the root and job lock, so a delayed delivery reports the
advanced job instead of acting on it. `--resume` continues the same frozen research and the same
writer run through the ledger after a crash. An unknown attempt stays unknown and is never resent.
A rerun reports the existing state; a terminal rejection stays rejected for its take. A changed recipe is
a new `SCROLL_PRODUCTION_V4_VERSION`, never an edit of an old job.

When a Scroll fails, `reasoning rejected` lists the refused answers with the validator's findings
(`packages/backend/src/reasoning/README.md`); that is where to look first.

Jobs: `content.produce-scroll` (above). Notices: none. Erasure: nonpersonal supply, nothing to erase.
Operator steps: `docs/v2/operations/scroll-production.md`.

The recipes the producer runs are the library plan in `../domain/library/` (one file per topic
system); `topics.ts` is only its index. The recipe key, the brief and the research pages all come from the plan. Neither private research nor
provenance is reachable through content's client-facing read ports.

## Stored recipes and the brief role (#674, D-412)

A recipe whose key starts with `gen-` lives in `content.recipes` and becomes a story like a recipe of the code: `subjectOf` reads its row, the key alone
gives the production version and the request bound, and its Scroll is held for review, attributed to its planet and given coverage. The columns
`scroll_v2` and `scroll_v3` hold the plans of older rows; nothing reads them, and a new row leaves both empty (0159).
`store.create` moves the recipe from `checked` to `queued` with the job row, and `store.finish` moves it to `produced` with the stored Scroll.

`propose-recipes.ts` and `recipe-brief.ts` are the proposing step. The role `content.recipe-brief` (version `recipe-brief.v3`, which asks for a person, a thing or a place it happens to and for nothing of the form, background class, one
request and at most one repair, `repairWithPreviousAnswer`) runs on the production harness through `proposeProduction`, so each paid attempt is in the
attempt ledger. Its run is `stableUuid("content.recipe-brief:<version>|<planet>|<facet or ->|<UTC day>|<retry>")`: derived from the request and never
from what it stores. `content.recipe_proposals` is the job row of this step: the first delivery freezes the context it sends there (`openProposal`),
and every later delivery sends exactly that, so the harness answers from its ledger even when other recipes were stored since and a kept answer is never
refused as a changed request. A row that is `completed` with recipes answers `already_proposed`; one that is `failed`, or `completed` with nothing
stored, answers `closed_failed` with the next retry number (`--retry`, at most 2). The outcomes follow the production job's convention (`settlementOf`):
a kept answer completes the run, an answer invalid after its repair or a conclusive provider failure closes it as failed, and an attempt of unknown
outcome, any refusal of the harness (it may have been sent), a spent budget or quota, or a scope that refused leave it open and are never resent.
After the answer one production transaction stores the recipes and closes the run: it takes the planet's advisory lock (`lockPlanetRecipes`), reads the
recipes that exist now, runs every draft check again against them (`decideDrafts`), inserts the accepted ones, settles the proposal and closes the
harness run. No network wait or model call holds it. `--dry-run` (`previewRecipeProposal`) reads the shared database only. The pages a proposal may use
are the ones the planet's recipes' jobs froze (`readCandidatePages`): nothing is fetched, and a planet none of whose recipes was ever produced has none,
so it is refused before any request.
The UTC day in the run's identity is today's unless the request pins one (`ProposeRecipesRequest.day`): Supply's gap loop (D-414) pins the day of an
attempt and sends it on every delivery, so a redelivery after midnight is the same request and the ledger answers it. The loop reads the outcome as
recipe keys and codes (`proposed` and `already_proposed` are stored recipes, `closed_failed` a failed attempt, `refused` a refusal no retry changes, `paused`
a spent budget, `failed` with an unknown or open run an attempt never to be resent) and records no model text.

`find-pages.ts` is the step before it (#895, "Finding new pages by web search" in the module README): web search finds pages on the research host list, code fetches and counts each one, and the eligible ones are listed to the brief role beside the pages the planet's jobs froze, the fresh ones first and marked `new` in the frozen context. A proposal's drafts are checked against the pages that context listed (`candidatesOfContext`) as well as the pages held now. The role and its instructions are unchanged (`recipe-brief.v2`): the mark is data. With search off nothing in this step changes.

`topic-proposal.ts`, `propose-topic.ts`, `topic-seeds.ts`, `grow-topics.ts` and `topic-growth-events.ts` are topic growth (#674, D-422): new topics under the
systems that exist, from pages code finds. `topic-seeds.ts` reads the links of the research pages of every recipe that is not retired (once each) and the candidate
pages they lead to, outside any transaction and through the research URL rule, and stores each candidate with a verdict (`content.topic_candidates`). The role
`content.topic-proposal` (version `topic-proposal.v3`: since #976, D-490 the topic carries a `question`, drafted in the same call and checked by `admitTopicProposal`; background class, one request and at most one repair, `repairWithPreviousAnswer`) runs on the production harness
through `proposeProduction` exactly as `content.recipe-brief` does: its run is `stableUuid("content.topic-proposal:<version>|<candidate page>|<UTC day of the attempt>|<attempt>")`,
the candidate pins the day of an attempt in flight, and `content.topic_proposals` freezes the context and the systems offered on the first delivery, so a redelivery sends
exactly that and the ledger answers it. The outcomes follow the same convention (`settlementOf`): a kept answer completes the run, an answer invalid after its repair or a
conclusive provider failure closes it as failed (the attempt is counted on the candidate, at most two, and the candidate waits for the next UTC day: `not_before`), a refusal that sent nothing (no
provider, the scope off, a request the harness cannot take, the role's failure brake) leaves the run open and **pauses**, and an attempt of unknown outcome or any other refusal of the harness (it may have
reached the provider) leaves the run open and **blocks the candidate** so nothing is ever resent; a late answer of a delivery whose candidate was blocked meanwhile still links the topic it made. After the answer one production transaction takes the catalogue's release lock, reads the catalogue
as it is then, runs `admitTopicProposal` and, if it admits, `appendReleaseIn` (the release, source `growth`), settles the candidate and the run and closes the harness run.
`grow-topics.ts` is one pass of the scheduled `content.grow-topics` job: gated by both switches and the production grant, kept within the growth cap and the size limit,
one pass at a time under a session advisory lock (the operator's `content propose-topic` takes the same one: `proposeUnderLock`), at most one proposal; it skips candidates backed off until the next UTC day and goes on past a page no system offers itself for. The claim covers seven worst-case page reads and one request with its repair.
`topic-review.ts` is the owner's approval of each topic that grew: `reviewCandidates` (the text an operator reads) and `decideTopic` (approve, which makes the topic servable if it has its supply, or reject, which retires it). A grown topic is withheld from `topicsNowServable` until approved, and the store of releases refuses a change that would show one.

## Publication: topic attribution and coverage

`completeWriterPublication` is private to production and has no consumer/composition attribution
port. (A story carried in from a file is proven another way, see above; both match the stored job with its recipe
in `publication-record.ts`.) It requires the current live production scope, the locked writer-stage job and actual
successful `closeProductionRun`. After its publication callback stores the immutable revision and
marks the exact job published, unexported helpers match the current policy, target asset and
revision, explanation identity, admitted Scroll status, document/provenance hashes, model
production run and writer prompt version, successful primary/repair accounting identities and
the job's exact writer receipt. Provider/model must be the configured real MiniMax family; a
normal fixture transport/model, arbitrary editorial/model-kind or explanation-ID lookalike,
missing job, foreign lineage, incomplete job or contradictory metadata does not gain authority.
The helpers read no reasoning SQL, request bytes, raw answers or research text. Actual closure
and bounded accounting come through the existing harness within the same production transaction.

Two things are then written in that same transaction, both decided by code from the recipe in the recipe book (the library
plan in `domain/library/`, D-033, or a recipe stored in `content.recipes`, D-412; `recipeOfJob` asks for the job's key):

1. **Planet.** The `0016` trigger already creates the exact revision's baseline discovery row.
   The hook projects one primary topic with weight 1 (the recipe's planet, for example
   `machine-learning.attention`) under `published-scroll-brief-taxonomy.v1`. Existing aggregate
   weight guards remain active.
2. **Coverage.** `admitRecipeCoverage` binds the recipe's facet (and optional supporting facet) to
   blocks of the stored document under the structural rule `scroll-recipe-coverage.paragraphs.v1`, and appends
   the first coverage head. A document with too few body blocks publishes without coverage and a
   `coverage_*` outcome is added to the job. See the content README, "Scroll coverage".

No immutable document/provenance bytes, personal encounters, activity, growth, series or
relationships change. Failure in either step rolls back writer closure, publication and metadata
together; same-run ledger replay recovers without resending a paid answer. Missing authority
remains unknown. Historical-published reconciliation is **unavailable**: completed old runs need a
separately named reasoning attestation read before any such capability can exist.

CI uses explicitly labelled transport identity stand-ins for positives and fault injection for
authority negatives; none is real provider or discovery journey evidence.

## Reels

Reels are not produced here. A Reel is a request to Cutroom, which has its own service, budget and
queue; its ordering, ledger and publication are in `../README.md` ("Reels from Cutroom").
