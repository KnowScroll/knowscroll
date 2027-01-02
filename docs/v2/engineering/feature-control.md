# Feature control

Each feature in `FEATURE_NAMES` (`packages/contracts/src/access.ts`) can go to nobody, to chosen groups or to everybody (D-522). An admin changes it in the
app, without a release. How it is stored and saved is in the [access module](../../../packages/backend/src/modules/access/README.md);
this page says how to work with it.

## Where the answer is asked

| Place | What it does for a person without the feature |
| --- | --- |
| `mountGuards` in `apps/api/src/http/scope-guard.ts` | Every route of the feature answers the 404 of a route that does not exist. Which route belongs to which feature is `routeFeatures` in `packages/contracts/src/route-features.ts` |
| `apps/api/src/realtime/scope.gateway.ts` | No room subscription, no typing, and nothing of the inbox without Talk |
| `packages/backend/src/modules/content/adapters/reels-gate.ts` | Reads that mix Reels and Scrolls answer with Scrolls only |
| `MAY_BUILD_MAP` in `packages/backend/src/modules/geography` | Reading is kept, but starts no map run and no model call; a queued run asks again when it starts; a region serves nothing more |
| `hasFeature` in the ports of `packages/backend/src/modules/rooms` | A room says nothing of Reels, and has no station without the Universe |
| Matchmaker, Talk search, a friend's visit | The nightly match leaves the person out; a search looks in chats only; a visit to their universe answers as one that is not shared; a room whose people are all without Rooms waits |

None of this rests on the order of two lines. A gated read has one provider, which cannot be built without the answer. These tests turn red
when a gate is left out or a route is opened by mistake: `route-features.test.ts` in contracts (every path a second time, by hand),
`feature-wiring.test.ts` in the API and in the worker, and `tests/integration/release/features-off.test.ts` (both real processes for
somebody without any feature).

The API asks for the person's features once at the start of every request, so the handlers find the answer in memory and a personal lock
does not wait for it.

The app asks `GET /v1/account/access` and hides the rest. Off means hidden, never deleted.

## Add a feature

Until an admin gives it to somebody, only members of `admin` see it. There is no migration. Run the typecheck after step 1: it asks for most
of steps 2 and 3. Look hard at the steps where nothing tells you.

| Step | What tells you that you forgot it |
| --- | --- |
| 1. `packages/contracts/src/access.ts`: its name in `FEATURE_NAMES` (a small letter, then small letters, digits and `_`, at most 40), what it needs in `FEATURE_NEEDS` | The compiler wants a line. **Nothing** says that `[]` is wrong: people then have it without what it needs. **Nothing** says that the name is bad before an admin saves, or that it was used before: it then goes to those who had it |
| 2. `apps/client/features/access/feature-parts.ts`: its entry: its tab, its screens, and a name for each button, each group of lines in the list of keys and each repeated read | Entry and names: the compiler. Screen: `feature-parts.test.ts`. Tab: `screen-gate.test.tsx` |
| 3. Words: `coming/coming-words.ts` (no date; `scene: undefined` is a page without a drawing), `access-panel/access-words.ts`, and in `access/no-trace.test.tsx` its words in `NAMES`, a row of its own in `HIDDEN`, and its name in the `HIDDEN` row of what it needs | The compiler, but **nothing** for `HIDDEN` |
| 4. Every way in asks for its part: `<Shown part="…">` round a button, `useShows()` with the same name for its key, `part: 'keys:…'` on the key's line in `shell/keyboard-map.tsx`, `useReadScope('read:…', scope)` for a repeated read. Put each page that shows one in `PAGES` of `no-trace.test.tsx` | **Nothing** for a part without a use, or for a page this test does not open. The test wants only one page that names the feature |
| 5. Routes: `packages/contracts/src/route-features.ts` and the list in its test | New group: the compiler. New route: `route-features.test.ts`. **Nothing** if you write `always on` in both places, as long as the feature has another route. In a group with one answer (`conversations`, all of `rooms`) a new route silently gets that answer, and only the list shows it |
| 6. Server: a job that works for it, or another feature's answer that shows it, asks `READ_OWN_STANDING` (the person it works for), `READ_STANDING` (somebody else) or, in the worker, `READ_STANDINGS` (many). Add that provider to `feature-wiring.test.ts` of the API or the worker | **Nothing** before it is in that test |
| 7. Try it as somebody without it: no way in, its address, its route | `tests/integration/release/features-off.test.ts` asks every route of a feature, in CI |

How a screen asks, and what happens when a feature goes while it is open: [client features](../../../apps/client/features/README.md#what-each-person-has).

## Remove a switch

When everybody has a feature for good, the switch is only weight. The panel marks such features.

| Step | What tells you that you forgot it |
| --- | --- |
| 1. Run `operator access report` ([worker commands](../../../apps/worker/README.md)) on every world: it must go to everybody | **Nothing**: whoever did not have it gets it with the release |
| 2. `packages/contracts/src/access.ts`: its name out of `FEATURE_NAMES` and `FEATURE_NEEDS`, also where another feature needs it | The compiler, which now shows most of steps 3 to 5 |
| 3. `packages/contracts/src/route-features.ts` and the list in its test: take away only its name. A route that needs two features keeps the other (`['rooms', 'reels']` without Reels is `'rooms'`); only a route of this feature alone becomes `always on` | The compiler, then `route-features.test.ts`. If you open a route of two in both places, tests notice only some of them: people without the other feature then reach the rest |
| 4. Server: take out the questions; the code behind them stays. Take the name out of a type that lists features too (`hasFeature` in `rooms/application/ports/room-ports.ts`) | The compiler for `features.<name>`; for callers of such a type only once the name has left it |
| 5. App: its entry out of `feature-parts.ts`, its words out of `coming-words.ts`, `access-words.ts` and `no-trace.test.tsx`; what stood inside `Shown` stays; its screens go to `EVERYBODYS` in `feature-parts.test.ts` | The compiler, which shows each `Shown`, `useShows` and `useReadScope`, but **nothing** for a `settings:` name, which stays valid. Screens: `feature-parts.test.ts` |
| 6. What was only there for people without it: a gate with its own file and its rows in `feature-wiring.test.ts`, a route, a drawing, the tests of the switch, its name in `access-answer.ts` and `account-access-panel.spec.ts` in `apps/client/e2e` and its step in `apps/client/maestro/coming-pages.yaml`. Tests of feature control itself that only borrow its name take another feature | `feature-wiring.test.ts` for a gate, the compiler for most tests; for the rest **nothing** |
| 7. `git grep -niw` for its name and for each of its part names: only the feature itself is left | This is the check for step 6 |

An app that is still installed keeps the feature: a name that is missing from the answer means `on`. The stored row stays and the report lists it as removed.
