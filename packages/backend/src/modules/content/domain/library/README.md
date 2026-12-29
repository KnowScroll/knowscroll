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
| **Recipe**         | One explanation unit the generator writes as a Scroll: a stable key, explanation unit, asset UUID, planet, facet (and optionally a supporting facet), a brief, and one to three research pages. It says nothing of the form (D-526). | §11                           |

## Files

- `plan.ts`: the shapes (`LibrarySystem`, `LibraryRecipe`).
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
- `generated.ts` and `recipe-draft.ts` (D-412): recipes stored in the database. `generated.ts` holds the reserved `gen-` key prefix, the key and
  explanation unit every stored recipe has, the `BookRecipe` shape the `RecipeBook` hands out and the statuses. `recipe-draft.ts` holds the strict
  shape of a model's proposal (title, facet, brief, pages) and `checkRecipeDraft`, which decides it (shape, facet, candidate pages and at least six
  passages in them, near-duplicates, identity). A brief may not ask for a quiz or for a thing to operate, because a Scroll has neither. A code recipe
  key, unit or asset never starts with the prefix (`generated.test.ts`).
- `closeness.ts`: `SYSTEM_CLOSENESS`, how close two systems' subjects are (0 to 1, one score per pair of systems, set once and the same for everyone), the
  authoring source of `content.system_closeness`. `closeness.test.ts` checks every pair of the plan has exactly one.
- `index.ts`: assembles the systems and the `RECIPES` record. `../../production/topics.ts` is a thin
  index over it.
- `library.test.ts`: the plan's acceptance rules (50 to 90 recipes, raised from 70 for the 15 recipes of #1065, at least three recipes and two facets per planet, a recipe for every facet, unique identities,
  allowlisted pages). `serving.test.ts` covers the serving rules.

## What a recipe says

A recipe names what a Scroll is about: who, what or where, the pages that tell it, and the facet it counts for. It says nothing of the form. The story's
own steps decide its parts and its pictures (D-526). Until then a recipe also carried a plan of sections and pictures for the writers of the
document v3; those writers get one from `production/old-plans.ts`, which only tests fill.

A recipe whose Scroll is still in an older form keeps serving it. Its standing is `not_started`, so `produce-library` offers a story, and a person
releases it.

## The recipes added later

Three Machine learning topics and their 12 recipes were added in #895 (D-481), (so the library held 67 recipes, 20 planets and 62 facets):

| Planet | Facets | Recipes (series in order, then related moves) |
|---|---|---|
| `machine-learning.recommender-systems` | `approaches`, `similarity`, `cold-start` | Series `filtering-approaches`, `similar-users`, `latent-factors`; `cold-start` leads to `filtering-approaches` |
| `machine-learning.reinforcement-learning` | `loop`, `exploration`, `rewards` | Series `discounted-reward`, `reward-hacking`; `reinforcement-loop` leads to `discounted-reward`; `exploration-exploitation` stands alone |
| `machine-learning.model-evaluation` | `errors`, `tradeoffs`, `pitfalls` | Series `confusion-matrix`, `precision-recall`, `accuracy-paradox`; `roc-threshold` leads to `precision-recall` |

Two recipes share a facet in three places (`similar-users` and `latent-factors` on `similarity`; `discounted-reward` and `reward-hacking` on
`rewards`; `precision-recall` and `roc-threshold` on `tradeoffs`), so these recipes' explanation units are named by the recipe key
(`machine-learning-<planet>-<recipe-key>-v1`), not by the facet.

A seventh system, How things work, and a second History planet were added in #1065 (D-518): 15 recipes, so the library holds 82 recipes, 24 planets and 77 facets. How things work names no `sceneFamily` and no `haze`: both are assigned from its id (`amber` for the haze, which Earth also has; a seventh system must share one, D-102, D-419). Each recipe's key is its facet's last part, and none is in a series or a related move.

| Planet | Facets and recipes (key = facet) | Pages |
|---|---|---|
| `how-things-work.everyday-mechanisms` | `soap-pump`, `retractable-pen`, `lockstitch`, `pumped-storage` | Soap dispenser and Check valve; Retractable pen; Lockstitch; Pumped-storage hydroelectricity |
| `how-things-work.forces-at-work` | `arches`, `apparent-weight`, `floating-ice`, `angle-of-repose` | Arch and Centring; Apparent weight; Iceberg; Angle of repose |
| `how-things-work.shapes-and-distances` | `regular-polygons`, `longitude`, `earth-moon-distance` | Regular polygon; Longitude; Lunar distance |
| `history.true-stories` | `dissolution-1905`, `flannan-isles`, `red-paperclip`, `million-dollar-homepage` | the page of each event |

The Flannan Isles brief keeps to what its page offers: the superintendent’s conclusion is given as his own view and not as a proven cause, and it asks for no supernatural explanation, no log book entry and no claim about bodies. The Dissolution of the union brief ends at what the offered passages hold (the recognition on 26 October and the accession on 18 November); the Karlstad talks come later in the page and are not offered. Retractable pen leaves out the page’s history section: it credits John J. Loud’s 1888 patent to the retractable pen, a patent usually described as the first ballpoint pen, so the brief asks for no history and no date; the page still offers at least four passages on the mechanism.

## Rules for editing the plan

- A recipe's `assetId` and `explanationUnitId` never change once a Scroll exists. Only the original
  three recipes share an explanation identity with a Reel.
- Every planet needs at least three recipes covering at least two facets. Each recipe is a distinct
  explanation, not a rephrase of a sibling.
- A brief is two to four sentences: the angle, what to explain and what to avoid. It asks only for
  what its research pages say, because the writer may assert only what the supplied passages support. When a brief and its
  pages disagree, make them agree in this order: narrow the brief to what the pages state; only where the brief's central point has no
  support in any of its pages, add one public page of the kind the library already uses that states it; never invent a claim, and never ask for made-up or "illustrative" numbers (see `black-hole-formation`: the page says a star of
  about eight Suns or more ends in a supernova and one of about 20 or more leaves a black hole, so the brief says that and not "more than eight Suns leaves a black hole").
  A brief does not repeat a page's sentence either: the writer takes up a brief's words, and nine words in a row of a passage are refused as a
  copy (the apostrophe splits a word, so "times the Sun's mass" is five words). `black-hole-formation` asks for a mass as "N times as massive as
  the Sun" in the text, because the brief's mass phrases ("around 20 times the Sun's mass or more" and the like) copied the page in the
  recipe's takes.
  It names no section, picture or form. Medical and similar topics
  say they are physiology or history, not advice.
- A page must tell of the period and the setting the brief is about (D-451): `industrial-towns` had a page on the cities of today, and its takes passed
  their benefits off as those of the 19th century, until it gained a page on Manchester in that century (D-452).
- Run every brief against its pages' passages before a pull request: a brief that repeats nine words of a passage is a copy the writer will make (D-450).
- `supportingFacetId` is for a second angle the brief explicitly asks the Scroll to cover.
- Research pages must be allowlisted (`infrastructure/research/public-pages.ts`) and fetchable. The
  story reads all of a recipe's pages together, up to 40,000 letters of each, and needs at least 6 passages in them. Run
  `node scripts/check-library-sources.mjs` after changing a page.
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
