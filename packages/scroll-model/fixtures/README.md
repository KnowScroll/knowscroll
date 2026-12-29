# scroll-model fixtures

**CI fixtures. Not product content.** Authored examples used by this package's tests and, later, by
renderer tests. They are never imported into the inventory or shown to readers, and every
provenance file says so (`production.kind: "fixture"`).

| Name | What it exercises |
|---|---|
| `attention-slowly` | poster template; drag-to-target diagram (two-axis gesture); heatmap chart whose caption number is anchored to a claim; illustrative slider simulation (`power` and `ratio`, readout with bands); disclosure holding a paragraph with inline code and a code block; table; limit callout |
| `weight-other-worlds` | non-illustrative simulation with a **personal** number input and `cards` view: constants bound by constant bindings, its range and default by value bindings, every number of its fallback text anchored; bar chart bound to claims; key-idea and limit callouts |
| `spring-neap-tides` | editorial template; step-through diagram on the grid layout; illustrative slider simulation with `linear` and `ratio` outputs, `cards` view and readout bands; timeline; limit callout |

Files per fixture:

- `documents/<name>.json` — the committed consumer document (each simulation carries the `display`
  scale that admission computed from its grid). The only fixtures exported to other
  packages (`@knowscroll/scroll-model/fixtures/<name>.json`), for renderer tests.
- `producer/<name>.draft.json` — what a writer model would return (`scroll-draft.v1`, untrusted
  input);
- `producer/<name>.provenance.json` — the compile input (`scroll-draft-provenance.v1`): identity,
  framing, claims, sources, offered media, production record;
- `producer/<name>.internal.json` — the committed internal provenance.

`producer/` holds claims, sources and URLs: it is not exported and dependency-cruiser keeps client
code out of it (`clients-never-import-scroll-producer-fixtures`).

Claims in `attention-slowly` and `weight-other-worlds` (including `clm-weight-range`, which the weight
simulation's input range binds to) are placeholders (`FIXTURE PLACEHOLDER`
quotes, `fixture.invalid` sources). The two claims in `spring-neap-tides` are the real NASA passages
from the frozen v1 library pack `content/model-scrolls/1aca9029bc97-3b65ffaa9073.json`.

Regenerate the outputs after a deliberate change to compile, measures or hashing:

```sh
pnpm --filter @knowscroll/scroll-model fixtures   # builds, then runs regenerate.mjs
pnpm format
```

## Stories (`scroll-document.v4`)

`documents/{homepage,manchester,watch}.json` are three stories with their staging. `longest.json` and `shortest.json` stand at the
two ends of the limits: the longest words and the fewest. The reader's tests, the gallery and the browser specs draw them.

## Hand-written document v3 fixtures

`documents/{fence,seasons,broad-street}-v3-ci.json` are the owner's three `CONTENT.md` topics as `scroll-document.v3`
Scrolls (#759), kicker "Fixture", compiled at revision 1 from their editorial sources in
`packages/backend/src/modules/content/fixtures/document-v3/`. The reader's tests, the gallery and the browser specs draw
them; dev imports the sources (never stage or live). A scroll-model test re-validates each with its measures and hash,
and a backend test compiles each source again and checks it equals the committed file. Regenerate after a change to a
source or to the compile:

```sh
pnpm --filter @knowscroll/scroll-model build && node packages/scroll-model/fixtures/regenerate-v3.mjs
pnpm format
```

## Live code programs (`live-pictures/`)

`live-pictures/heart.json` and `live-pictures/seasons.json` are two real programs a model wrote in the step 7 round 6 prototype
(`{ title, controls, code }`, the shape `content live-picture put` reads) that the prototype's checker and strict judge passed.
They are not exported as a package entry (tests read the files); the store-time check, the operator command
and the browser tests run them, so a change to the pen or to the check is proven against programs that were really written.
They are labelled fixtures, never product content.

## Picture kinds fixture (#895)

`pictures/new-kinds-v3-ci.json` holds sixteen CI samples of the seven picture kinds added to `scroll-document.v3` in #895: a picture, the paragraphs that show it, the state of each and its linked phrases. They were converted from the round 6 prototype's real samples (`tmp/step7/looks6/data-*.js`) into the product shapes, and each sample's `adaptations` lists what could not be kept. They are not documents, but the gallery's pictures board draws them, so the file is exported as `@knowscroll/scroll-model/fixtures/pictures/new-kinds-v3-ci.json` (`fixtures.test.ts` allows exactly this export beside the documents); `src/v3/newer-kinds-fixtures.test.ts` holds every picture to the validator and every state and phrase to its picture.
