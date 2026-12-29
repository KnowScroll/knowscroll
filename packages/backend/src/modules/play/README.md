# modules/play

What a person earned when Scrolls still had questions (D-063, D-188): landmarks, and the week's Orbit. No Scroll has a question any more
(D-536), so nothing is added here. What was earned stays theirs to see in the Universe, to export and to erase.

Start at [public.ts](public.ts) and the [wall test](wall.test.ts). From the repository root, run
`pnpm --filter @knowscroll/backend exec vitest run src/modules/play` for local rules; `tests/integration/modules/play.test.ts` is the
real-database test.

## Entry points

| Operation | Route | Authority, effects, failure |
|---|---|---|
| `readLandmarks(authority)` | `POST /v1/play/landmarks/read` | The caller's own landmarks, newest first (key, name, finish, Scroll, day), each with the primary catalogue topic of its Scroll (`topicId`, from Content's `READ_ENCOUNTER_TOPICS`, absent when the Scroll is withdrawn). The client sets each on the planet of that topic (D-084, D-214). It answers while recording is paused; nothing in it forms or moves a place. |
| `readOrbit(authority, {timeZone?})` | `POST /v1/play/orbit/read` | This week's Orbit: the distinct days of the week (Monday to Sunday in the person's time zone, UTC for a name the database does not know) on which the caller answered a question, out of three (D-215). Derived from `play.calls`, which no longer grows, so it reads 0 from the first Monday on. It writes nothing. Pure calendar rules in `domain/orbit.ts`. |

## The wall (D-063)

What a person answered, whether it was right, sparks and landmarks are shown back to the person and exported to them, and go nowhere else. The
wall is two allow-lists in `.dependency-cruiser.cjs`, so it holds for every module, named or not, and for a path through one:

- `play-wall-only-roots-import-play`: only this module, the apps' composition roots, tests and the erasure registry import `modules/play/`.
- `play-wall-play-imports-two-public-surfaces`: this module imports only the `public.ts` of `identity` and `content`, plus infrastructure and
  contracts.
- `wall.test.ts`: no production file outside this module names a play table, so nothing reads a pick from the tables either.

`pnpm boundaries:probe` proves the rules can fail.

## Tables, erasure

| Item | Detail |
|---|---|
| Tables | `play.landmarks` (0077): one row per person and revision: the key and name the person saw, the finish (`gold` or `plain`) and the time. `play.calls` and `play.scroll_results` (0074): the answers and their tally, read by the Orbit (the days alone) and the export. Nothing writes to any of them. |
| Clear, account deletion | erased (all three tables, universe-keyed) |
| Export | `play.scrolls`: per Scroll its title (if still reachable), sparks, combo and, for each question, its words, the option picked, whether it was right and when. `play.landmarks`: each landmark's name, finish, day and Scroll title. No identifier. |
| Erasure order | third in the registry (after rooms and feedback): nothing refers to play rows |

Decisions: D-063, D-064, D-082, D-188, D-214, D-215, D-536. Contract: `packages/contracts/src/play.ts`.
