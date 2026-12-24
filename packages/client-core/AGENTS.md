# packages/client-core

App logic shared by web, Android and iOS: the API client, the query cache, account scopes, controllers and recorders. Read [README.md](README.md).

## Easy to break here

- Everything private belongs to the account scope of one account and privacy epoch, and ends with it (sign-out, account switch, new epoch). Only device preferences and the deletion receipt live outside.
- A command (mutation) never retries by itself. A retry of the same request keeps the same command ID, so the server does it once.
- The `query-client` entry is loaded first by the app. Do not import the API client, contracts, Zod or oRPC into it: the first download grows.
- Scroll admission is not for a device: parse with `parseScrollDocument`.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/client-core exec vitest run src/deletion-receipt.test.ts
pnpm --filter @knowscroll/client-core typecheck
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

The screens that use this package are in `apps/client`. Type-check it too when you change what a controller returns.
