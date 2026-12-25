# packages/ui

Shared components and the Scroll readers for React Native and the web. Read [README.md](README.md).

## Easy to break here

- A component draws and reports an action (`onAction('save')`). It does not call the API, route or decide permission: the app does.
- Build from `@knowscroll/design-tokens` only.
- Do not show a control that has no backend.
- A control that goes somewhere takes `href`, so on the web it is a real link (Enter, middle-click, new tab).
- `name.ts` and `name.web.ts` are both entry points. Check both.

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/ui exec jest src/actions/button.test.tsx   # a file or a folder
pnpm --filter @knowscroll/ui typecheck
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

Files named `*.web.test.tsx` run in the web (jsdom) project, others in the native one. Real browser behaviour is tested by `apps/client/e2e` in CI.
