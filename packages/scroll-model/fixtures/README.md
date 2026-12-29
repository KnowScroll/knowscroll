# scroll-model fixtures

**CI fixtures. Not product content.** Labelled stories (`scroll-document.v4`) with their staging, for tests, the gallery and the browser specs. They are never
stored in a library or shown to readers. Other packages import them as `@knowscroll/scroll-model/fixtures/<name>.json`.

| Name | What it is |
|---|---|
| `manchester`, `homepage`, `watch` | Three stories as a reader gets them. `manchester` is also in code, `src/scroll/test-support/manchester.ts` |
| `longest`, `shortest` | The two ends of the limits: the most words and the fewest |

`catalogue/edition-1.json` holds every word a picture could use in the first edition of the catalogue. `stage/edition.test.ts` compares the language of today with it.

They hold no claim and no source: what a story rests on is made for a test by `content/adapters/story.fixture.ts`.
