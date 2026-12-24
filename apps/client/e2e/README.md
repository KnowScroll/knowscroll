# Browser smoke tests

These tests run Chromium over actual Expo exports. [playwright.config.ts](playwright.config.ts)
starts two private fixture servers: `production` serves `dist/` and `gallery` serves `dist-gallery/`.
The exports use edge-like headers, including CSP. Authored HTTP fixtures stand in for the API;
a browser assertion is not evidence of a real provider, personal activity or dev backend behavior.

In CI, `client build` builds both exports once, and each of the eight `client e2e` machines installs
Chromium and runs its own part of them (`node e2e/split.mjs run i/8`); the required `client` check
passes only when every part did (D-440). Locally, `pnpm --filter @knowscroll/client test:web` runs the whole suite. To focus that configured suite, use
`pnpm --filter @knowscroll/client exec playwright test -c e2e/playwright.config.ts --project production account-smoke.spec.ts`.
The build prerequisites still apply. The config refuses focused-only tests, uses one worker and
has zero retries; keep those assertions and failure visibility intact.

A new `*.spec.ts` runs by itself, against the production export; a spec of the gallery export is
named in the config's `gallerySpecs`. [listed.test.ts](listed.test.ts), a client test, fails when a
named spec is gone or when a file that declares browser tests is not named `*.spec.ts`.

## How CI shares out the tests

[split.mjs](split.mjs) gives each machine single tests, not files, balanced by the seconds recorded
in `times.json` (Playwright's `--shard` cuts by count, which put most of the slow tests on one
machine). It fails if the parts together do not hold every listed test exactly once, if Playwright
selects anything but the part, or if a test of the part has no result. So a test must not depend on
another test having run: give each its own page and data.

`times.json` only affects the balance. A test that is new or renamed counts as the average of its
file. When the machines drift apart, record again from the job logs of a passing run:

```sh
for id in $(gh run view <run-id> --json jobs --jq '.jobs[] | select(.name | startswith("client e2e")) | .databaseId'); do
  gh run view --job "$id" --log > "$TMPDIR/e2e-$id.log"
done
node apps/client/e2e/split.mjs record "$TMPDIR"/e2e-*.log
```

`node e2e/split.mjs plan 8`, from `apps/client`, shows the parts. [split.test.mjs](split.test.mjs)
runs in the `integrity` job.

Specs cover keyboard/link semantics, responsive layouts, privacy/scope disposal and complete
reader/social/room journeys. Fixtures and videos are supported test inputs, not dead product
content. Production exports must omit gallery and development evidence markers; gallery exports
provide the positive control. The optional native lane owns emulator evidence, not this suite.
