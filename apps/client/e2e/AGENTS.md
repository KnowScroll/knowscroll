# apps/client/e2e

Playwright browser tests over the two web exports, `dist/` and `dist-gallery/`. Read [README.md](README.md).

## Easy to break here

- Two tests run at the same time on one machine, and tests of one file may run on different machines. No test may depend on another test: give each its own page and data.
- A new `*.spec.ts` runs without being listed, against the production export. Name a spec of the gallery export in `gallerySpecs` in `playwright.config.ts`.
- A fixture that signs somebody in calls `answerAccess(page)` from `./access-answer`. Without it the app shows "Can't reach KnowScroll", and a weak test passes on that page: ask for a heading of the screen.
- The answers come from authored HTTP fixtures. A pass says nothing about dev or a real provider.
- No retries, and `test.only` is refused. Fix a flaky test; do not add retries.
- A test shares its machine, so nothing may need the browser to be fast. Wait for what the screen says, not for a moment of an animation.
- Take `AxeBuilder` from `./axe`. It waits until nothing with words fades any more; axe reads half-faded text as low contrast, and `toBeVisible()` is true from the first frame of a fade.
- No fixed waits. Wait with `expect(...)`, `expect.poll` or `waitForResponse`. `node scripts/fixed-waits.mjs` refuses new ones.
- Use a browser only for what needs one. Put logic in a unit test.
- The production export must not carry gallery or developer markers.

## Run one spec

From the repository root. CI runs all of them.

```sh
pnpm --filter '@knowscroll/contracts...' build      # the three dots also build what it needs
pnpm --filter @knowscroll/client build
pnpm --filter @knowscroll/client build:gallery
pnpm --filter @knowscroll/client exec playwright test -c e2e/playwright.config.ts --project production account-smoke.spec.ts
```

For a gallery spec use `--project gallery`. Do not run `playwright install` on a machine you share: it deletes the browsers of other Playwright versions while somebody uses them. If none is there, `PLAYWRIGHT_SKIP_BROWSER_GC=1` keeps the others. For a second run on one machine, set `KS_E2E_PRODUCTION_PORT`, `KS_E2E_GALLERY_PORT` and `KS_E2E_OUTPUT_DIR`.
