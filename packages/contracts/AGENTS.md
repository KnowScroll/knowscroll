# packages/contracts

The shapes that travel between the server and the apps: Zod schemas and oRPC routes. Read [README.md](README.md), starting at "Find the contract for a journey".

## Easy to break here

- A schema only describes a shape. It does not check who is asking: the backend module does.
- Keep old request, response and stored shapes until you have checked every reader and writer. Old app builds and old receipts still use them.
- When a new strict form fails to parse, never fall back to an older command.
- Only wire code here: nothing that runs on one side only, and no data transforms.
- A new route installs nothing by itself: add the controller in `apps/api/src/routes.ts`.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/contracts exec vitest run src/account.test.ts
pnpm --filter '...@knowscroll/contracts' typecheck   # this package and everything that uses it
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

Web and native bundles read this package from `dist/`: run `pnpm --filter '@knowscroll/contracts...' build` before you bundle.
