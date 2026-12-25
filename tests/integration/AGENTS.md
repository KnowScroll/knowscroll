# tests/integration

Real modules, the API and the worker against a disposable PostgreSQL. Read [README.md](README.md).

## Easy to break here

- Clone one database per test file (`createTestDatabase()` in `beforeAll`) and drop it after. A clone per test makes the suite slow.
- The server must be disposable. Never point it at dev, the owner's database (port 5432 on the owner's Mac) or the Reel pool.
- Do not weaken a privacy, lock, retry or accounting assertion to get green.
- Fixtures and fake providers are labelled. They never prove a live journey.
- A change to recommendation, planet formation or new-content demand also runs the [simulation lab](simulation/README.md).

## Test what you changed

From the repository root:

```sh
export KS_TEST_DATABASE_URL=<disposable server; a role that can create databases>
pnpm --filter @knowscroll/integration-tests exec vitest run --project integration modules/account-deletion.test.ts
pnpm --filter @knowscroll/integration-tests typecheck
pnpm --filter @knowscroll/integration-tests test:simulation   # only for the changes named above
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

`release/` tests need built release trees and run in CI. Their files run side by side, each with its own database, processes and ports: share nothing between them.
