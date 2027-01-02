# packages/scroll-model

What a Scroll document is: schemas, limits and checks. It runs on the server, the web and phones. Read [README.md](README.md).

## Easy to break here

- Only Zod, and no Node built-ins: the same code must run on a phone.
- Apps import the public entry only, never `./producer`, `./internal` or `./admission`. A phone reads what was checked before it was stored.
- Public modules must not import `internal/`, `producer/` or `admission/`: an app would get them too.
- A new or changed rule needs a test with a document that breaks it and the code it expects.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/scroll-model exec vitest run src/scroll/scroll.test.ts
pnpm --filter '...@knowscroll/scroll-model' typecheck
pnpm boundaries && pnpm boundaries:probe
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

Fixtures are labelled test data, never product content ([fixtures/README.md](fixtures/README.md)).
