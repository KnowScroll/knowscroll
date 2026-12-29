# scroll-model fixtures

**CI fixtures. Not product content.** Labelled stories (`scroll-document.v4`) with their staging, for tests, the gallery and the browser specs. They are never
stored in a library or shown to readers. Other packages import them as `@knowscroll/scroll-model/fixtures/<name>.json`.

| Name | What it is |
|---|---|
| `manchester`, `homepage`, `watch` | Three stories as a reader gets them. `manchester` is also in code, `src/scroll/test-support/manchester.ts` |
| `longest`, `shortest` | The two ends of the limits: the most words and the fewest |

They hold no claim and no source: what a story rests on is made for a test by `content/adapters/story.fixture.ts`.
