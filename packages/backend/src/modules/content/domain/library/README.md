# Library plan

Code-owned data that says what KnowScroll holds Scrolls for. It is the **authoring source** of the topic catalogue (D-419):
`content catalogue sync` imports its systems, planets and facets as the next release of the catalogue in Postgres (`../catalogue/`,
`content-concepts.v1`), and the first release is exactly this plan. What the code reads of topics, facets, labels, looks and thresholds is the
catalogue port, not this file; the recipes below are still read from here (and from `content.recipes`) through the `RecipeBook`.
It lives in `domain/` because the catalogue's import and its seed are pure functions of it. It has no behaviour, no storage and no model call.

| Term               | Meaning                                                                                                                                                                                                                                     | Blueprint                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **System**         | A broad domain, such as Machine learning. Parent of its planets.                                                                                                                                                                            | Topic system, organising star |
| **Planet** (topic) | An explored subtopic, such as Attention. Forms from at least three distinct qualified explanation units over at least two facets.                                                                                                           | §12                           |
| **Facet**          | A kind of angle on a planet (mechanism, example, limits...) written as a topic-specific id with a one-line meaning.                                                                                                                         | Region                        |
| **Recipe**         | One explanation unit the generator writes as a Scroll: a stable key, explanation unit, asset UUID, planet, facet (and optionally a supporting facet), a brief, one to three research pages, and whether it is interactive and of what kind. | §11                           |

## Files

- `plan.ts`: the shapes (`LibrarySystem`, `LibraryRecipe`, `INTERACTIVE_KINDS`, `ScrollV2Plan`, `ScrollV3Plan`).
  A `LibrarySystem` may also name its `sceneFamily` (the silhouette) and its `haze` (one of teal, cobalt,
  coral, amber, pink, violet; a different one for each of the first six systems). Scenes gives both to a system once and never
  changes them, so edit them for new systems only (D-102); a new system that names none gets them assigned from its id, and may repeat
  one (D-419). A system, planet or facet may also carry `sameMeaningAs`: the earlier wordings that its new wording only rephrases, which
  keeps the certificates decided against them valid (see "Rules for editing the plan"). A system or planet may carry a `question` (#976, D-490):
  one sentence ending in "?", the owner's approved text, which a galaxy's black hole shows; `content catalogue sync` stores it, and a node that
  names none keeps the question the catalogue holds. Today the Machine learning and Computing nodes of the plan carry theirs; the other systems have none yet.
- `earth.ts`, `space.ts`, `machine-learning.ts`, `human-body.ts`, `computing.ts`, `history.ts`, `how-things-work.ts`: one
  system each, with its planets, facets and recipes. The record key of a recipe is the operator key
  (`content produce-scroll --topic <key>`).
- `continuity.ts`: which recipes form a series (ordered, 2 to 4 parts, one planet) and which are
  related perspectives, by recipe key. `content admit-continuity` admits them (D-059). `continuity.test.ts`
  checks them.
- `serving.ts`: pure rules over the plan and over stored recipes: which recipes serve a catalogue brief (`servingOrder` over any list, `recipesServing` for the plan alone), a recipe's standing from
  its takes, which take a send should name, and what a library run queues.
- `generated.ts` and `recipe-draft.ts` (D-412): recipes stored in the database. `generated.ts` holds the reserved `gen-` key prefix, the key,
  explanation-unit and plan every stored recipe has, the `BookRecipe` shape the `RecipeBook` hands out and the statuses. A stored recipe is a
  **document v3** recipe (#781, owner decision 4 on #771): its plan is the proposal's own `shape` and section intents and nothing else
  (`StoredScrollV3Schema`, the rule migration 0124 checks, `generatedScrollV3PlanOf`, which adds `misconception: none`); it names no pictures, so the
  writer picks the kinds from the closed set by what its passages hold, and the statement picture is always available. `GENERATED_SCROLL_V3_MARKER`
  is the key-only stand-in the code that holds just a key reads (its shape and sections are placeholders). `recipe-draft.ts` holds the
  strict shape of a model's proposal (title, facet, brief, `shape`, two or three `sections` of 4 to 120 characters, pages) and `checkRecipeDraft`, which
  decides it (shape, facet, candidate pages and the passage pool, near-duplicates, identity). The words a brief or a section may not name are `quiz`,
  `quizzes` and `interactive`: document v3 has no place for them; a diagram, chart or picture may be named now. A code recipe key, unit or asset never
  starts with the prefix (`generated.test.ts`).
- `closeness.ts`: `SYSTEM_CLOSENESS`, how close two systems' subjects are (0 to 1, one score per pair of systems, set once and the same for everyone), the
  authoring source of `content.system_closeness`. `closeness.test.ts` checks every pair of the plan has exactly one.
- `index.ts`: assembles the systems and the `RECIPES` record. `../../production/topics.ts` is a thin
  index over it.
- `library.test.ts`: the plan's acceptance rules (50 to 90 recipes, raised from 70 for the 15 recipes of #1065, at least 22 interactive over all
  six kinds, at least three recipes and two facets per planet, a recipe for every facet, unique identities,
  allowlisted pages). `serving.test.ts` covers the serving rules.

## Recipes produced as v2 Scrolls

No recipe is produced as a v2 Scroll any more, and the code that wrote one is deleted (#815, D-442): the v2 writer, the `scrollV2`, `stageKit` and `stagePlan` plan fields, and the v2 plan each recipe had (it was kept in `production/spike-v2/former-v2-plans.ts` for the v2 spike and the tests until then). The 22 recipes a drawing kit drew became document v3 recipes in #787, and the other 33 (the 32 plain v2 recipes and the v1 recipe `exoplanet-kinds`) in #790. Stage and main still serve the v2 Scrolls the writer made. `library.test.ts` pins that every recipe carries `scrollV3`.
`content regenerate` makes a take again for a recipe the plan marks v2 or document v3 (D-197).

## Recipes produced as document v3 Scrolls

A recipe with `scrollV3` is written as a `scroll-document.v3` Scroll and held for an operator's read (#771, #783). Since #787 the
22 recipes that had a drawing kit carry it, and since #790 every other recipe does too, so **every recipe of the library is planned as
a document v3 Scroll** and none is planned as v1 or v2. None names a drawing kit (the field is deleted, #815). A document v3
has no kit: its pictures come from the closed set of six kinds (`statement`, `flow`, `cycle`, `grid`, `chart`, `plan`). Every drawing kit is deleted from the code (the last, `earth-sky.v1`, whose recipes were `seasons`, `seasons-hemispheres` and `seasons-limits`, with #835).

The other 33 (#790) are `seasons-elsewhere`, `tides-coasts` and `greenhouse-limits` (Earth & sky); `exoplanet-kinds` (Space); the three
immune-system recipes (Human body); the nine recipes of Computing; the twelve first Machine learning recipes; and the five of History.
`docs/v2/operations/scroll-production.md` lists them by batch.

Three Machine learning topics and their 12 recipes were added in #895 (D-481), each recipe planned as a document v3 Scroll from the start (so the library holds 67 recipes, 20 planets and 62 facets):

| Planet | Facets | Recipes (series in order, then related moves) |
|---|---|---|
| `machine-learning.recommender-systems` | `approaches`, `similarity`, `cold-start` | Series `filtering-approaches`, `similar-users`, `latent-factors`; `cold-start` leads to `filtering-approaches` |
| `machine-learning.reinforcement-learning` | `loop`, `exploration`, `rewards` | Series `discounted-reward`, `reward-hacking`; `reinforcement-loop` leads to `discounted-reward`; `exploration-exploitation` stands alone |
| `machine-learning.model-evaluation` | `errors`, `tradeoffs`, `pitfalls` | Series `confusion-matrix`, `precision-recall`, `accuracy-paradox`; `roc-threshold` leads to `precision-recall` |

Two recipes share a facet in three places (`similar-users` and `latent-factors` on `similarity`; `discounted-reward` and `reward-hacking` on
`rewards`; `precision-recall` and `roc-threshold` on `tradeoffs`), so these recipes' explanation units are named by the recipe key
(`machine-learning-<planet>-<recipe-key>-v1`), not by the facet. Their plans name only today's six picture kinds; the research notes found
that some pictures (a loop between an agent and its environment, a curve, a scatter, cells of a table) would be drawn better by new kinds.

A seventh system, How things work, and a second History planet were added in #1065 (D-518): 15 recipes, each planned as a document v3 Scroll from the start, so the library holds 82 recipes, 24 planets and 77 facets. How things work names no `sceneFamily` and no `haze`: both are assigned from its id (`amber` for the haze, which Earth also has; a seventh system must share one, D-102, D-419). Each recipe's key is its facet's last part, and none is in a series or a related move.

| Planet | Facets and recipes (key = facet) | Pages |
|---|---|---|
| `how-things-work.everyday-mechanisms` | `soap-pump`, `retractable-pen`, `lockstitch`, `pumped-storage` | Soap dispenser and Check valve; Retractable pen; Lockstitch; Pumped-storage hydroelectricity |
| `how-things-work.forces-at-work` | `arches`, `apparent-weight`, `floating-ice`, `angle-of-repose` | Arch and Centring; Apparent weight; Iceberg; Angle of repose |
| `how-things-work.shapes-and-distances` | `regular-polygons`, `longitude`, `earth-moon-distance` | Regular polygon; Longitude; Lunar distance |
| `history.true-stories` | `dissolution-1905`, `flannan-isles`, `red-paperclip`, `million-dollar-homepage` | the page of each event |

No recipe of #1065 names a myth: the Apparent weight page does not say that a lift makes a person heavier is a common wrong belief, and a source for a myth needs a person's review. The Flannan Isles brief keeps to what its page offers: the superintendent’s conclusion is given as his own view and not as a proven cause, and it asks for no supernatural explanation, no log book entry and no claim about bodies. The Dissolution of the union brief ends at what the offered passages hold (the recognition on 26 October and the accession on 18 November); the Karlstad talks come later in the page and are not offered. Retractable pen leaves out the page’s history section: it credits John J. Loud’s 1888 patent to the retractable pen, a patent usually described as the first ballpoint pen, so the brief asks for no history and no date; the page still offers at least four passages on the mechanism.

**Marking a recipe changes nothing a reader is served.** The recipe's current v1 or v2 revision keeps serving until a v3 revision
is produced, read and released; the release policy releases a v3 that replaces a served v1 or v2 when every check passes. Until
then the recipe's standing is `not_started` (its served Scroll is not a document v3), so `produce-library` offers its first take at
the v3 production version. Only an operator's `content produce-library` run makes the v3 revision: supply never commissions a
recipe the plan marks v2 or v3. The kit code stays until each kit is deleted, one kit at a time, after the owner has read that kit's rewrites.

### How a v3 plan is written

- `shape` is `argument`, `mechanism` or `story`. `sections` are two or three short lines, one intent for each section, in reading
  order. `pictures` are one to three, each a kind and what it is there to show; leave them out and the writer chooses by what its
  passages hold. `misconception` is copied from the recipe's v2 plan when it had one (only `seasons` has a myth, with its reviewed source; every
  other former v2 plan said `none`), else `none`: `exoplanet-kinds` never had a v2 plan, and its brief states no common wrong belief. A v3 plan has no landmark, no Final call control and no stage plan: those are v2's.
- **Check every picture against the passages the writer is offered, not against the whole page.** The tool
  `$KS_DEV_ROOT/tmp/step5/tools/offered-passages.mjs <recipe-key>... [--url <page>] [--find "<text>"]` prints them for a recipe from the cached
  pages, with the real `extractResearch` and `evidencePassages` of the built backend (build the worker and API first), and `--find` says which
  passage holds a sentence or a figure. A page gives the writer the paragraphs,
  list items and headings of 60 characters or more among its first 8,000 characters (`extractResearch`), cut into passages (`evidencePassages`).
  Figures in a table, an infobox or a figure caption are never passages, and a long page's later sections are not there. A figure
  the writer cannot cite is refused by the compile, so a picture that needs one is a failed take. Say what the picture shows in words the
  passages hold. Text inside a `<math>` element is not a passage either, so a formula or a notation such as O(n) is not offered.
- A chart carries only figures a passage states, in one unit, written the way the passage writes them (a figure written as "152.10×10^6 km"
  cannot be a bare value). A brief that asks for made-up or "illustrative" numbers is rewritten so a picture uses only stated figures, or a
  kind with no numbers (a flow, a cycle, a grid, a list statement). A chart's unit is made of words a passage uses, so a percentage is the
  unit `%` (the word "cent" is no passage's word). A statement picture never asks for a quotation (a page that quotes a person, as Cottonopolis
  does, leaves the quotation to the text), and a source's name never appears in a Scroll. A purpose never says "the page" or names a source.

## Landmarks and the Final call control

A v2 plan could also carry `landmark: {key, name}` and `finalCall: {kind: 'tilt'}` (D-187, D-188). Both were plan data that code
set into the document; the writer never wrote them. Every former v2 recipe named a landmark (D-199, D-217: short, plain and never a claim of
mastery), and `seasons`, the only one with the tilt, became a document v3 recipe in #787. A document v3 plan has neither field, and the
plan holds no v2 plan since #790 (and the field is deleted, #815), so **no recipe awards a landmark or hands the reader the tilt** until a landmark is designed for document
v3; the revisions already published keep theirs, and play awards nothing for a revision whose document has none. The landmarks were in the former v2 plans, which are deleted with the v2 writer; a stored v2 revision keeps its own.

## Rules for editing the plan

- A recipe's `assetId` and `explanationUnitId` never change once a Scroll exists. Only the original
  three recipes share an explanation identity with a Reel.
- Every planet needs at least three recipes covering at least two facets. Each recipe is a distinct
  explanation, not a rephrase of a sibling.
- A brief is two to four sentences: the angle, what to explain and what to avoid. It asks only for
  what its research pages say, because the writer may assert only what the supplied passages support. When a brief and its
  pages disagree, make them agree in this order: narrow the brief to what the pages state; only where the brief's central point has no
  support in any of its pages, add one public page of the kind the library already uses that states it (the passages are checked, see "How a v3 plan is
  written"); never invent a claim, and never ask for made-up or "illustrative" numbers (see `black-hole-formation`: the page says a star of
  about eight Suns or more ends in a supernova and one of about 20 or more leaves a black hole, so the brief says that and not "more than eight Suns leaves a black hole").
  A brief does not repeat a page's sentence either: the writer takes up a brief's words, and nine words in a row of a passage are refused as a
  copy (the apostrophe splits a word, so "times the Sun's mass" is five words). `black-hole-formation` asks for a mass as "N times as massive as
  the Sun" in the text, because the brief's mass phrases ("around 20 times the Sun's mass or more" and the like) copied the page in the
  recipe's takes at `scroll-production-v3.v3` and `.v4`; since `.v6` (D-450) it also asks for each kind's range of masses only in the grid, because
  a range has one natural wording and the text kept copying it. Mind the picture limits too: in a grid cell (at most 60 characters) it asks for the mass
  short, in Suns ("a few to hundreds of Suns"), because the long form overflowed the cells at `.v5`.
  It names no block type; `interactive` and `interactiveKind` carry that. Medical and similar topics
  say they are physiology or history, not advice.
- A section is one point. Two sections that say the same thing make every take say it again: `black-hole-horizon` stopped at `.v5` after three
  takes that each gave the escape rule in five or six paragraphs, because its first two sections ("the boundary" and "inside it, escape needs more
  than light") were one point. Since `.v6` (D-450) its brief says the rule once, in the first section, and the other two hold the far view and the way in.
- A section's source must say what the section is for, in the period and setting it is about (D-451). `industrial-towns` asked for the costs and
  chances of the new towns, and its only page gives those for cities today, so both written takes passed present-day benefits off as 19th-century ones; with three period passages left for a whole Scroll, its next takes filled
  the gaps with the page's other present-day statements, until it gained a page on 19th-century Manchester (Cottonopolis, D-452).
  `next-token-generation` cited the Seq2seq page for how a language model writes, so every take explained it with an encoder–decoder translator.
  A worked example asks only for what its page works: `attention-example`'s page names its example sentence but shows no alignment, so the brief
  walks one step of the mechanism on it (the step that writes "contrôle") and gives no weights.
- Run every plan string (brief, sections, picture purposes) against its pages' passages before a pull request: a section intent reaches the writer
  word for word, so one that repeats nine words of a passage is a copy the writer will make (D-450, D-451).
- `supportingFacetId` is for a second angle the brief explicitly asks the closing section to cover.
- Research pages must be allowlisted (`infrastructure/research/public-pages.ts`) and fetchable. The
  writer is offered the passages of all a recipe's pages together, at most 64 (it needs at least
  4), so name one long page or two short ones. Run `node scripts/check-library-sources.mjs` after
  changing a page.
- Every system has a `sceneFamily` and a planet may override it (`terraced.v1`, `ridged.v1` or
  `archipelago.v1`). The Scene projection draws from it, and a drawn object never changes family, so
  set it once when the system or planet is added. Earth's assignments are fixed by a test.
- A new system needs its closeness scores (#871). `closeness.ts` holds `SYSTEM_CLOSENESS`: one score from 0 to 1 (at most three decimals) for every
  pair of systems, ids sorted within the pair, and `closeness.test.ts` fails until the new system has one with each other system. The scores are reviewed in the
  pull request that adds the system, and `content catalogue sync` stores them in the release that adds it (a pair with no score, or a score that differs from a
  stored one, refuses the release). A stored pair never changes, so choose them once.
- A series order must come from the briefs: declare it only where one recipe builds on the one before
  it, and say why in a comment. A recipe is in at most one series, and is the source of at most one
  related move (the model holds one related slot per source revision). Related moves point to a
  different facet of the same planet, or to a planet the brief itself leans on; never to a series
  neighbour. Series ids and part order never change for Scrolls already admitted: a changed
  declaration becomes a new series revision.
- Adding a facet, planet or system, or editing a meaning, takes effect when `content catalogue sync` imports the plan as a new release
  (no deploy of the code that reads it; see "Library plan and concept catalogue" in `../../README.md`). Stored coverage stays readable
  across a release, because a binding pins its own facet's meaning and a release only changes the digest. Editing a meaning is a
  semantic change unless you declare it a rewording: put the old text in `sameMeaningAs` of the same node (`catalogue sync` checks it
  is the wording being replaced) and certificates decided against the old wording stay valid; leave it out and they are dropped from reads
  until `content readmit-coverage` decides them again (for the published Scrolls and for the Reels made from an approved script). A facet is added after the existing ones and never reordered: its place in the list is
  the site its region is drawn on. A node is never deleted from the plan to retire it: `sync` reports what the plan no longer names and
  retires nothing.

## Checking the pages

`scripts/check-library-sources.mjs` fetches every page through the product's fetcher and builds each
recipe's evidence passages, printing counts only. It needs `pnpm build` and network access.

Status: the plan is _implemented_. Every research page was last checked on 24 Oct 2026 (see the PR
that added the plan for the summary); pages change, so re-run the script before a generation batch.

## Follow a plan edit through its callers

`content catalogue sync` imports identities, labels and meanings from this plan as a release of the catalogue. Production chooses the
recipe; Scenes uses the node's visual family from the release; coverage admission pins exact facet meanings of the current release.
`content catalogue sync --dry-run` previews the import and `content readmit-coverage --dry-run` previews coverage decisions for published
Scroll and Reel revisions. It calls no provider but still needs an authorized disposable/operator database.
Changing a brief is not permission to rewrite an already admitted revision or paid request ID.

Run `pnpm --filter @knowscroll/backend exec vitest run src/modules/content/domain/library`
from the root. The recipe, continuity and serving fixtures check identities and relationships.
Use the [source checker](../../../../../../../scripts/README.md) when changing research pages;
its network results are different evidence from these authored fixtures.
