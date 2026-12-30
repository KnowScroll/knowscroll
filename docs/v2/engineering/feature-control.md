# Feature control

Reels, the Universe, Talk, threads and rooms can each go to nobody, to chosen groups or to everybody (D-522). An admin changes it in the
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

1. Add its name to `FEATURE_NAMES` and what it needs to `FEATURE_NEEDS`, in `packages/contracts/src/access.ts`.
2. Give its routes an entry in `packages/contracts/src/route-features.ts`, and in the list of its test. A route without one does not compile.
3. If a job works for it, or it shows up inside another feature's answer, ask `READ_OWN_STANDING` or `READ_STANDING` there.
4. In the app, give it its name and its "coming" page.
5. Add one refused route to the table in `apps/api/src/http/scope-guard.test.ts`, and a test for the job if there is one.

There is no migration. Until an admin gives it to somebody, only members of `admin` see it.

## Remove a switch

When everybody has a feature for good, the switch is only weight. The panel marks such features.

1. Look at `operator access report` on every world: it must go to everybody.
2. Remove the name from `FEATURE_NAMES` and `FEATURE_NEEDS`. The compiler now shows every other place.
3. Make its routes `always on` in `route-features.ts`.
4. Remove the questions (`features.<name>`) and their tests; the code behind them stays.
5. Remove its "coming" page from the app.

An app that is still installed keeps the feature: a name that is missing from the answer means `on`. The stored row stays and the report
lists it as removed.
