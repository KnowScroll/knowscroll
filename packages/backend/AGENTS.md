# packages/backend

All server logic, without a web framework: `infrastructure/`, `modules/`, `reasoning/`. Read [README.md](README.md), then the README of the module you change.

## Easy to break here

- `domain/` is pure. `application/` reaches the outside only through ports. `adapters/` hold SQL and I/O.
- Reach another module only through its `public.ts`.
- Write personal data inside `withPersonalScope`: it locks the person's root and checks the privacy epoch again after waiting.
- Open transactions only through `infrastructure/postgres` (lint). Commit receipt, effects and job together. No model or network wait inside.
- A model is called only through the reasoning harness, so budgets and records always apply.
- Play and room results must never change ranking or places. Do not add to an allow-list in a `wall` test or boundary rule to make it pass.
- A new personal table must be declared for erasure and export: see "Adding a personal store" in the README.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/backend exec vitest run src/modules/identity   # your folder
pnpm --filter @knowscroll/backend typecheck
pnpm boundaries
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

SQL behaviour is tested in [tests/integration](../../tests/integration/README.md).

## Do not touch

- `src/modules/content/adapters/cutroom/wire-v1/`: a byte-for-byte copy; CI checks its hashes.
- `src/infrastructure/postgres/database.generated.ts`: generated (see `migrations/AGENTS.md`).
