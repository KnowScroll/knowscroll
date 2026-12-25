# migrations

Reviewed SQL, applied in order. Read [README.md](README.md) up to "Historical rollout notes".

## Easy to break here

- Never edit or delete a migration that reached a shared database. Write a new one. A test holds the SHA-256 of each file.
- A new migration is `NNNN_purpose.sql` plus its entry, with its SHA-256, in `src/registry.ts`. Check the next number on a fresh `origin/dev` just before you merge.
- The whole batch runs in one transaction: no `CREATE INDEX CONCURRENTLY`.
- The header comment says: owner module, authoritative or derived, main queries, indexes, growth, retention, erasure, and what older running processes do.
- A new personal table also needs erasure and export ([backend README](../packages/backend/README.md#adding-a-personal-store)).

## After a schema change

CI compares `packages/backend/src/infrastructure/postgres/database.generated.ts` byte for byte. Regenerate it with an empty disposable database:

```sh
pnpm --filter '@knowscroll/api...' build
KS_WORLD=ci DATABASE_URL=<that database> node apps/api/dist/migrate.js
DATABASE_URL=<that database> pnpm --filter @knowscroll/backend db:types
```

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/migrations test
pnpm --filter @knowscroll/migrations lint:sql
```
