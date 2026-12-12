# matchmaker

Opt-in matching (Rooms v6, #965, design 5.3). A person who says yes is put, by code, into a small closed engine room with strangers who
read the same thing. This module owns the opt-in, a per-person copy of what matching may read, the invitations a written room sends, and
the jobs that refresh the copy and group the people. **This README describes the first step**: the opt-in, the inputs and the nightly
grouping. Writing a room, inviting people, opening it, topping it up and resting it are the next step and are marked planned below.

## Follow one night

1. Mira turns matching on in Settings (`POST /v1/matchmaker/opt-in`). It needs a claimed sharing profile. The opt-in row says she is on and
   that her inputs are due now.
2. Every half hour `matchmaker.sweep-inputs` looks at the opted-in people whose inputs are due and hands each universe to a
   `matchmaker.refresh-inputs` job (and moves the next look 30 minutes on, a lease).
3. The refresh enters Mira's own personal scope as the system actor `matchmaker.refresh`. If her reading is not being recorded, it stops,
   keeps nothing new and looks again in a day. Otherwise it reads her map through Geography's public `READ_GEOGRAPHY_SCENE_INPUT` and
   stores the library topics of her factual planets and the library systems of her factual stars in `matchmaker.inputs`. Her next look is 20
   hours on.
4. At 21:30 UTC (03:00 in India) `matchmaker.match` runs. It reads one pool: the opted-in people, active, not being cleared and recording,
   whose inputs are under 48 hours old and name a planet. It groups them (`domain/grouping.ts`). For every person in a proposed group it
   enters that person's own scope as the system actor `matchmaker.match` and checks them again (still opted in, still recording, a claimed
   profile, room for another engine room) and reads their side of the pairs in the group: who they blocked, who blocked them, who their
   friends are, and which engine rooms they are in, left or were removed from. What it learns changes the grouping, which runs again,
   until every member of every group has been checked and every pair judged. The groups that stand are the answer.
5. Today the answer ends there: the worker logs how many groups stood. **Planned (task 2):** one model call writes the room, invitations
   go out, the room opens at two yeses, is topped up and rests.

## Rules

| Rule                                                                                                                                                                  | Where                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| A person qualifies: opted in, recording on, a claimed profile, at least one formed planet, fewer engine rooms than the limit (rooms they are in plus invitations waiting) | `domain/qualify.ts`; the person's own scope in `match.ts`  |
| A group has 4 to 8 people (`KS_MATCHMAKER_MIN_GROUP`, `KS_MATCHMAKER_MAX_GROUP`) and a topic every one of them formed                                                  | `domain/grouping.ts`                                       |
| The topic is a planet; only for people a planet did not take, a system whose star every member formed                                                                | `domain/grouping.ts`                                       |
| Among systems that gather as many people, the one nearest what its people formed goes first (mean `Catalogue.closeness` to their other systems)                       | `domain/grouping.ts`                                       |
| The topic is one the library covers: a servable topic, a system that has one                                                                                          | `application/match.ts` (catalogue)                         |
| Never two people where one blocked the other, either way round                                                                                                         | grouping, with what each person's scope says               |
| Never a group of only friends: at least one pair are strangers                                                                                                         | grouping                                                   |
| Never a person with an engine room on the topic they are in, left or were removed from                                                                                 | grouping, with `READ_ENGINE_STANDING`                      |
| A person is in at most one group a night; the same inputs, rules and date give the same groups, whatever order the people arrive in                                   | grouping (a hash of the date and the account orders them)  |
| A person whose personal root is busy is left out for the night; any other failure fails the job, which runs again                                                      | `application/match.ts`                                     |

## What the module owns

| Table                | Holds                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matchmaker.opt_ins` | One row per universe that said anything: `enabled`, `notify_match` ("Tell me when I'm matched", on by default), when it changed, when the inputs are next due   |
| `matchmaker.inputs`  | A disposable copy: `planet_keys` and `system_keys` (library topic and system IDs, at most 200 of each), refreshed from the person's own map. Never returned    |
| `matchmaker.invites` | The invitations a room sends (task 2): the room as a plain ID, the person and universe, when sent and lapsing, the answer. Counted against the limit of rooms   |

Queues: `matchmaker.sweep-inputs` (cron every 30 minutes, no payload), `matchmaker.refresh-inputs` (one universe, its epoch and the
recording generation the sweep saw) and `matchmaker.match` (cron nightly, no payload). Use cases: `MATCHMAKER_OPT_IN` (`read`, `set`, for
the API); `REFRESH_MATCHMAKER_INPUTS`, `SWEEP_MATCHMAKER_INPUTS` and `RUN_MATCH` (for the worker). Settings are `KS_MATCHMAKER_MIN_GROUP`
(4), `KS_MATCHMAKER_MAX_GROUP` (8) and `KS_MATCHMAKER_MAX_ENGINE_ROOMS` (3), read by the worker.

## The wall

What matching reads is the reason two strangers share a room, and nobody may learn it.

- `matchmaker.inputs` is read by this module alone. `wall.test.ts` fails if any other production file or migration names it. The pool is
  one query over this module's own tables; Geography is read only through its public port, inside the person's own scope.
- A refresh needs the person's reading to be recorded, and keeps nothing new while it is paused. The pool leaves out a person whose
  recording is off, and the person's own scope rechecks it.
- No contract carries a list of planets or stars: `packages/contracts/src/matchmaker.test.ts` fails if any wire shape names one. The opt-in
  answer is two switches and whether a profile is claimed. A proposed group names its people and its topic, and nothing else.
- The block of one person by another is read through Social's server-only `READ_BLOCKERS_AMONG` and only ever leaves a pair out of a
  group; it is never returned, logged or made visible.
- Rooms answers one question for the matchmaker, in the person's own scope: how many engine rooms they are in and the topics of the
  ones they are in, left or were removed from (`READ_ENGINE_STANDING`). It names no room, member, message or time.

## Erasure

All three tables are keyed by `universe_id`. A Clear and a full erasure delete them and the queued refresh of the universe, so a Clear
also cancels every invitation the person had not answered, and the person must opt in again. Room membership is Rooms' and survives a
Clear. Account deletion goes through the same universe eraser; there is nothing account-keyed left. The export holds whether matching is
on and whether the person is told.

## Not done here

- Writing a room (`matchmaker.write-room`), invitations and notices, opening at two yeses, top-up, rest, the operator commands, and the
  client (task 2 to 4).
- A hook that refreshes a person's inputs when Geography forms a new planet (`GEOGRAPHY_APPLIED`). The 20-hour refresh and the sweep cover
  it; a person who forms a planet is matched the next night after their next refresh.
