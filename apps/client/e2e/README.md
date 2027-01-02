# Browser smoke tests

These tests run Chromium over actual Expo exports. [playwright.config.ts](playwright.config.ts)
starts two private fixture servers: `production` serves `dist/` and `gallery` serves `dist-gallery/`.
The exports use edge-like headers, including CSP. Authored HTTP fixtures stand in for the API;
a browser assertion is not evidence of a real provider, personal activity or dev backend behavior.

In CI, `client build` builds both exports once, and each `client e2e` machine (up to eight) installs
Chromium and runs its own part of them (`node e2e/split.mjs run i/n`); the required `client` check
passes only when every part did (D-440). Locally, `pnpm --filter @knowscroll/client test:web` runs the whole suite. To focus that configured suite, use
`pnpm --filter @knowscroll/client exec playwright test -c e2e/playwright.config.ts --project=production account-smoke.spec.ts`.
The build prerequisites still apply. The config refuses focused-only tests, runs two tests side by side and
has zero retries; keep those assertions and failure visibility intact.

A new `*.spec.ts` runs by itself, against the production export; a spec of the gallery export is
named in the config's `gallerySpecs`. [listed.test.ts](listed.test.ts), a client test, fails when a
named spec is gone or when a file that declares browser tests is not named `*.spec.ts`.

A fixture of a signed-in person also says what they have ([access-answer.ts](access-answer.ts), `answerAccess`: everything, but
for what the spec names). Without that answer the parts that can be switched off (D-522) wait, and the bar has no tabs.
A spec without an account says so with `signedOut` ([account-fixture.ts](account-fixture.ts)): with no answer about the session at all, every
page but Explore and Keep only says that it can't reach KnowScroll, and a test that does not look at the page itself stays green.

## Which specs a pull request runs

A pull request runs the specs its change can affect; the merge queue runs all of them
([rules](../../../docs/v2/operations/github-and-delivery.md#what-a-pull-request-runs)). The map is
[`scripts/checks/browser-areas.mjs`](../../../scripts/checks/browser-areas.mjs): an area is a set of
spec name prefixes, and each client folder names its area. A changed file also brings the areas of the
folders that import it. A changed spec runs itself and a changed fixture or helper the specs that
import it. A folder that is not in the map is shared and runs everything.

**A new spec must start with a prefix of an area**, and be in the area of every screen whose address it
writes out (`page.goto('/explore')`), or `plan.test.mjs` (in the `static` job) fails.

## How CI shares out the tests

[split.mjs](split.mjs) gives each machine single tests, not files, balanced by the seconds recorded
in `times.json` (Playwright's `--shard` cuts by count, which put most of the slow tests on one
machine). It fails if the parts together do not hold every listed test exactly once, if Playwright
selects anything but the part, or if a test of the part has no result. So a test must not depend on
another test having run: give each its own page and data. `KS_E2E_SPECS` (spec file names) limits a run
to those files, with the same guarantees; `client build` asks `split.mjs size 380 8` for the number of
machines: one per 380 seconds of recorded test time with the config's workers, but at most eight and none empty,
so the average can be higher.

`times.json` only affects the balance. A test that is new or renamed counts as the average of its
file. When the machines drift apart, record again from the job logs of a passing run:

```sh
for id in $(gh run view <run-id> --json jobs --jq '.jobs[] | select(.name | startswith("client e2e")) | .databaseId'); do
  gh run view --job "$id" --log > "$TMPDIR/e2e-$id.log"
done
node apps/client/e2e/split.mjs record "$TMPDIR"/e2e-*.log
```

`node e2e/split.mjs plan 8`, from `apps/client`, shows the parts. [split.test.mjs](split.test.mjs)
runs in the `integrity` job. A test takes longer beside another one, so a recording is only right for the number of
workers it was made with.

Specs cover keyboard/link semantics, responsive layouts, privacy/scope disposal and complete
reader/social/room journeys. Fixtures and videos are supported test inputs, not dead product
content. Production exports must omit gallery and development evidence markers; gallery exports
provide the positive control. The optional native lane owns emulator evidence, not this suite.
