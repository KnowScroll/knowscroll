# @knowscroll/scroll-model

The one format of a Scroll, **`scroll-document.v4`** (in the code: `Scroll`): a short true story in paragraphs, and what the picture above them
shows. The package holds its schema, the language its pictures are written in, its reading time, its cover, and the checks before it is stored.

It is pure TypeScript and Zod: no React, no platform API, and no Node built-in outside tests. The API, the worker and the app (web and native) run the
same code, so a document, a hash and a picture mean the same thing everywhere. Nothing in a document is ever executed.

The formats before it, `scroll-document.v1` to `v3`, are gone from this package (D-536). Their stored rows stay in the library, and the backend reads
only the ids and the words of their parts (`content/adapters/citing-parts.ts`).

## Entry points

| Entry | Who may import it | Contents |
|---|---|---|
| `@knowscroll/scroll-model` | everyone | `Scroll`, `readScroll`, `SCROLL_SIZE`, `coverOf`, `paragraphOf`, the reading time, the anchor of a shared moment, `ClientCapabilities`, the edition of the catalogue, canonical JSON and its hash |
| `@knowscroll/scroll-model/stage` | everyone | The language of the pictures: the `Staging` schema, the catalogue of things, the layout, and the words that describe a picture |
| `@knowscroll/scroll-model/admission` | backend only | `sealScroll`, `checkScroll` and `checkStaging`: every check before a Scroll is stored |
| `@knowscroll/scroll-model/internal` | backend only | `ScrollEvidence` (`scroll-provenance.v4`): the passages, where they come from, which paragraph cites which, and how the Scroll was made. `editionFor`: the edition an app must have to draw its pictures |
| `@knowscroll/scroll-model/producer` | backend only | What only the making needs, so that no phone loads it. Of the words of a Scroll or of an answer: `copiedRuns` (no run of nine words taken from a source, D-013) and `unstatedFigures` (no figure that no passage states, D-208, D-302). Of its pictures: `THING_NOTES` and `BACKDROPS` (what the writer model is told about the catalogue), `yearsInWords` and `castOfPictures` |
| `@knowscroll/scroll-model/fixtures/<name>.json` | tests only | Labelled stories, see the [fixture guide](fixtures/README.md) |

dependency-cruiser enforces who may import what, and `pnpm boundaries:probe` proves it: `clients-never-import-scroll-internals`,
`clients-never-import-scroll-admission`, `scroll-model-public-entry-is-self-contained`, `contracts-are-wire-only`, `scroll-model-is-portable` and
`scroll-model-depends-on-zod-only`.

## The document

| Field | What it is |
|---|---|
| `schemaVersion` | `"scroll-document.v4"` |
| `assetId`, `revision` | The immutable revision; a change is a new revision |
| `language`, `explanationUnitId` | A BCP 47 subset; the explanation it shares with its Reel, so the two are not counted twice |
| `series` (optional) | Its place in a series of Parts |
| `title`, `dek` | The title, and one line under it for the cover, cards and search |
| `paragraphs[]` | 6 to 24, each `told` (with the few words set in bold) or a `quote` (with who said it). The id is what a kept place, a shared moment, a question and the reading record name |
| `staging` | The stages of the picture and which paragraph begins each of their beats (`stage/language.ts`) |
| `questions[]` | One to three questions the Ask sheet offers |
| `integrity` | SHA-256 of the canonical JSON of the document without this field |

`SCROLL_SIZE` holds what still is a Scroll. How long one should be is asked of the writer (`content/production/story`), not here.

- **Reading a document on a device.** `readScroll` checks the shape and answers `valid` or `invalid` with what is wrong and where. It never checks the
  pictures or the hash again: `checkScroll` did that before the Scroll was stored.
- **Reading time** (`scroll-measures.v4`) is counted from the words (230 a minute) and two seconds for each new picture, whenever it is asked. It is never stored in the document.
- **The cover** (`coverOf`) is the first stage with its first beat, drawn by the same code as the opened Scroll.
- **A moment** is one whole paragraph. Its anchor names the paragraph and the hash of its words, and carries no words itself.
- **What a client declares.** `ClientCapabilities` holds the names of the formats a client opens, and in `catalogue` the edition of the words its pictures may use.
  `editionFor` says which edition a staging needs. A new thing, state, look or place is a new edition (`stage/edition.ts`; a test fails until it is one), so an app
  that was open or installed before it is never given a picture it cannot draw. An app that names no edition is given no Scroll. The `blocks`, `pictureKinds` and `livePictures` that an installed app of before sends are accepted and not read.

## Tests

`pnpm --filter @knowscroll/scroll-model test` from the root, on its own when you look at the timing assertions, as CI does. They prove the checks of a Scroll and of its
pictures, that hashing and reading depend on no locale, that no entry needs dynamic code (a strict content policy refuses it), and that hostile text costs linear time.
