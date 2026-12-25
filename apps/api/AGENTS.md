# apps/api

The NestJS HTTP server: guards, controllers and wiring. Read [README.md](README.md).

## Easy to break here

- A controller only translates a request and its outcome. Rules and data access live in `packages/backend`.
- Use a backend module through its `public.ts`, or its `nest-providers` from the composition root. `pnpm boundaries` refuses deeper imports.
- Do not wait for background work inside a request. Commit the receipt and the job together, and let the worker do it.
- A new controller is listed in `src/routes.ts`; its dependencies are wired in `src/app.module.ts`.
- No `fetch`, provider SDK or `console` here (lint). Logs carry IDs and codes, no free text.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/api exec vitest run src/http/feedback.controller.test.ts
pnpm --filter @knowscroll/api typecheck
pnpm boundaries
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

HTTP with a real database is tested in [tests/integration](../../tests/integration/README.md).

## Do not

Do not start `dist/main.js`, migrate or run `dist/operator.js` without reading [runtime configuration](../../docs/v2/engineering/runtime-configuration.md).
