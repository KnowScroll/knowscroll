# Integration and installed-release tests

These tests check how real modules work together against disposable PostgreSQL. For example,
[account deletion](modules/account-deletion.test.ts) fills registered stores, starts deletion and
checks erasure and retry behavior. [The HTTP journey](release/account-http.test.ts) drives the
installed API and worker so source-level dependency injection alone cannot pass it.

## Choose the test layer

| Command from the root | What it exercises | Required setup |
| --- | --- | --- |
| `pnpm --filter @knowscroll/integration-tests test` | Module/infrastructure integration and role-evaluation projects (not the simulation lab) | `KS_TEST_DATABASE_URL` for a disposable PostgreSQL server; a role that can create databases |
| `pnpm --filter @knowscroll/integration-tests exec vitest run --project integration modules/account-deletion.test.ts` | One module journey using the same setup | The same disposable server, not an owner's database |
| `pnpm --filter @knowscroll/integration-tests test:evaluation` | Synthetic role contexts through the fixture reasoning harness | The same server; no real provider key or content-quality claim |
| `pnpm --filter @knowscroll/integration-tests test:simulation` | The [algorithm simulation lab](simulation/README.md): synthetic readers drive the real recommendation, formation and Planner modules, and invariants judge the run | The same server; no provider, a labelled fixture model |
| `pnpm --filter @knowscroll/integration-tests test:load` | The [load test](load/README.md) of #674's design target (10,000 topics, 100,000 assets, a reader with thousands of places): manual, tens of minutes, not in any CI job; its report is [load-test-674.md](../../docs/v2/operations/load-test-674.md) | A disposable server you may fill with several gigabytes; superuser role |
| `pnpm --filter @knowscroll/integration-tests test:release` | Deployed `pnpm deploy` trees, migrations, HTTP and worker lifecycle | `KS_RELEASE_DIR` plus the disposable server; see the hosted `build` job |

The [hosted checks workflow](../../.github/workflows/checks.yml) supplies PostgreSQL, media tools,
built packages and release trees. D-010 allocates these database/release suites to hosted Actions.
The commands above are for selecting and understanding those jobs, not instructions to point
them at dev, the owner's databases or the shared Reel pool.

## How isolation works

[support/global-setup.ts](support/global-setup.ts) builds a template with all registered migrations,
the pg-boss schema and fixture queues. Each ordinary test file calls `createTestDatabase()` to clone
it, then drops its clone. Helpers create/drop only names with the `ks_it_*` prefix; the PostgreSQL
service itself must still be disposable. When `CI` is `true`, the setup also turns `fsync`,
`full_page_writes` and `synchronous_commit` off on that server
([support/throwaway-server.ts](support/throwaway-server.ts)); no test here crashes PostgreSQL.

Release test files run side by side, four at a time. Each owns its database, its processes and, through
[support/processes.ts](support/processes.ts), ports from its worker's own block.
[support/release-global-setup.ts](support/release-global-setup.ts) runs the deployed `migrate.js` once
into a template that the files clone; `boot.test.ts` and the refusal cases still start from an empty
database. Release fixtures stop only the processes they started. The two canary files read in real time,
because the server bounds what a reader may claim by the clock, so each takes about two minutes.

[support/queues.ts](support/queues.ts) labels fixture queues. Seeded records and fake providers are
also fixtures. They must not become product data, observed user activity or provider evidence.
A passed fixture is evidence for its asserted behavior, not deployment, real model quality,
physical-device parity or a successful live privacy journey.

## Failures and recovery

Read the failing assertion and its owning module README before changing a fixture. Do not weaken
a privacy, lock, retry or accounting assertion to make a cleanup pass. A setup failure means the
journey did not run; record it separately from a behavioral failure. Preserve command IDs and
original recording generations when exercising retries. Unknown paid outcomes remain liabilities;
fixture recovery must never teach production code to resend them.

The [boundary probes](boundaries/) check import, manifest, transaction and network restrictions
without a database. Run them through the root `boundaries:probe`, `boundaries:manifests`,
`lint:probe` and `lint:probe:network` commands.
