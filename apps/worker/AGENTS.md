# apps/worker

Runs background jobs (pg-boss) and the operator commands. Read [README.md](README.md).

## Easy to break here

- A queued job is not permission. Check the account, privacy epoch and authority again before any effect: they may have changed while it waited.
- A delivery, a business run and a paid attempt are three things. Never resend a paid call whose outcome is unknown: reconcile it.
- No model call or other network wait inside a database transaction.
- A new consumer goes in its module's file in `src/modules/`; `src/jobs.ts` lists those files' consumers.
- The worker creates no schedules. `dist/migrate.js` does, from the queue declarations.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/worker exec vitest run src/jobs.test.ts
pnpm --filter @knowscroll/worker typecheck
pnpm boundaries
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

Unit tests need no provider. Jobs with a real database are tested in [tests/integration](../../tests/integration/README.md).

## Do not

Some operator commands call providers and spend money. Read the README section of a command and the [provider budgets](../../docs/v2/engineering/contributing.md#providers-and-money) before you run one.
