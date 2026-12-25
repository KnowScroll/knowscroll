# apps/client

The Expo app for web, Android and iOS. Read [README.md](README.md) (long: search its headings) and [features/README.md](features/README.md) (which folder owns which screen).

## Easy to break here

- `app/` holds routes only. Put no test there: every file in `app/` becomes a route.
- `name.ts` and `name.web.ts` are both entry points. Check both: the bundler picks one by platform, not by an import.
- Logic shared by all platforms (state, retries, command IDs) belongs in `packages/client-core`, not in a screen.
- Do not import backend code, or scroll-model's `admission`, `producer` or `internal` entries. The import check and lint refuse it: admission is too slow for a phone, the others are server only.
- React Native Web does not write `accessibilityState` to the page. Set `aria-*`, and use `spaceActivates` on a checkbox, radio or switch.
- A new keyboard key needs a row in `features/shell/keyboard-map.tsx`.
- Check a changed screen at phone and desktop widths against its design (`docs/v2/README.md`).

## Test what you changed

From the repository root:

```sh
pnpm --filter @knowscroll/client exec jest features/universe/back-with-outer.test.ts   # a file or a folder
pnpm --filter @knowscroll/client typecheck
pnpm exec eslint --max-warnings 0 <files>
pnpm exec prettier --check <files>
```

Put files before `--selectProjects native`, or drop the option: `jest --selectProjects native <files>` reads the file names as project names and runs the whole client suite.

Browser tests are in `e2e/` and run in CI.

## Do not touch

- `android/`, `ios/`: generated, never committed.
- `public/live-frame.js`: copied byte for byte; a test holds its hash.
