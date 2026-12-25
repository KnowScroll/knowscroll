# packages/scroll-model

What a Scroll document is: schemas, limits and checks. It runs on the server, the web and phones. Read [README.md](README.md) from "Start with a document".

## Easy to break here

- Only Zod, and no Node built-ins: the same code must run on a phone.
- Apps import the public entry only, never `./producer`, `./internal` or `./admission`, and not `admitDocument`, `admitBlock` or `validateDocument` by name. Admission is too slow for a device.
- Public modules must not import `internal/`, `producer/` or `admission/`: an app would get them too.
- A new or changed rule needs a test with a document that breaks it and the code it expects.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/scroll-model exec vitest run src/display.test.ts
pnpm --filter '...@knowscroll/scroll-model' typecheck
pnpm boundaries && pnpm boundaries:probe
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

## Do not edit by hand

Generated fixtures. [fixtures/README.md](fixtures/README.md) says how to regenerate them. Fixtures are labelled test data, never product content.
