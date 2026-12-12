# matchmaker

Opt-in matching (Rooms v6, #965, design 5.3). A person who says yes is put, by code, into a small closed engine room with strangers who
read the same thing. This module owns the opt-in, a per-person copy of what matching may read, the invitations a written room sends, and
the jobs that refresh the copy and group the people, write a room, send the invitations, open the room at two yeses, top it up and rest
it.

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
5. The nightly pass (`application/nightly.ts`) queues one `matchmaker.write-room` for each of the first `KS_MATCHMAKER_ROOMS_PER_NIGHT`
   (5) groups, because a room nobody joins still costs a model call. The job's ID follows from the night's date and the group's place in
   it, so a second pass the same night queues nothing more. Where the world has no room writer (`KS_REASONING_ROOM_ENABLED` off) a group
   stays a proposal.
6. `matchmaker.write-room` (`application/write-room.ts`) visits each person again in their own scope as `matchmaker.write-room`
   (a person who no longer qualifies is left out; a blocked pair or too few people ends the job with no room), makes **one model call**
   with the topic's catalogue title and description and nothing else (no name, no reading, no count of anyone), and lets code check every
   word (name 1 to 40 characters, one sentence of at most 140 with no link, `@`, address, number or person's name, a look from the kit
   whose palette reads, two or three residents through `checkCast`). The harness gives one repair; a draft that still breaks a rule is
   no room, and the group is made again the next night. A good room is stored by Rooms as `forming`: invisible to everyone, with its
   General, look and cast. Each person is then asked in, in their own scope: an invitation that lasts `KS_MATCHMAKER_INVITE_DAYS` (3) and
   a `match_invite` notice unless they turned "Tell me when I'm matched" off. If fewer than `KS_MATCHMAKER_OPEN_AT` (2) could be asked
   in, the room is deleted again.
7. A person sees the invitation as a card (`GET`-like `POST /v1/matchmaker/invites/read`): the room's name, description and look, its
   topic and title, "N readers", how many said yes and who (by name), and the residents with what each role does. They answer yes or no
   (`POST /v1/matchmaker/invites/answer`). The second yes opens the room in the same transaction: its status becomes `open`, everyone who
   said yes becomes a member, and the residents' welcome is looked at as soon as someone is here. A later yes joins an open room while the
   invitation lasts and the room has room (at most 8). A "not now" may still become a yes until the invitation lapses; a yes is never
   taken back (a member leaves the room itself).
8. `matchmaker.settle` (cron every 15 minutes, and queued ten seconds after a yes) does the rest, step by step, each from the state it
   expects (`application/settle.ts`): it opens a room two people said yes to at the same moment, so neither saw the other's yes; deletes
   a `forming` room whose invitations all lapsed with nobody in, with its invitations, so nothing is left once the purge has run; rests
   an open room with no message by a person for 21 days (`RULES.engine.restAfterDays`); deletes a room that rested for
   `KS_ROOMS_RESTING_DELETE_DAYS` (60); and tops up an open room that has fewer than `KS_MATCHMAKER_MIN_GROUP` (4) people, counting
   invitations that wait, with one newly matched person on the room's topic: qualified like any other, not blocked with a member, not a
   friend of everyone in it (the room must keep a pair of strangers), and never someone who left or was removed from a room on that
   topic. A resting room is never topped up, never invited to and has no residents; a member's message wakes it (a rule in Rooms'
   `kinds.ts`, `wakeOnMessage`, so the owner can flip it).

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
| An invitation lasts 3 days; a room opens at 2 yeses; fewer yeses when the invitations lapse and the room is deleted with them                                          | `domain/lifecycle.ts`, `application/invites.ts`, `settle.ts` |
| An invitation not answered, or answered yes with the room not yet open, holds one of the person's 3 engine-room places and the room's topic                           | `domain/lifecycle.ts` (`holdsPlace`), `application/visit.ts` |
| An answer is idempotent: the same answer changes nothing, a no can become a yes until the invitation lapses, a yes is never taken back                                | `domain/lifecycle.ts` (`answerPlan`)                        |
| What the room writer is told: the topic's title and description only; what it may write is every word checked by code, with one repair                                 | `rooms/application/room-writer.ts` and `room-writer-check.ts` |
| A person whose personal root is busy is left out for the night; any other failure fails the job, which runs again                                                      | `application/match.ts`                                     |

## What the module owns

| Table                | Holds                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matchmaker.opt_ins` | One row per universe that said anything: `enabled`, `notify_match` ("Tell me when I'm matched", on by default), when it changed, when the inputs are next due   |
| `matchmaker.inputs`  | A disposable copy: `planet_keys` and `system_keys` (library topic and system IDs, at most 200 of each), refreshed from the person's own map. Never returned    |
| `matchmaker.invites` | The invitations a written room sends: the room as a plain ID and its own topic, the person and universe, when sent and lapsing, the answer, and when a yes became a membership. Counted against the limit of rooms |

Queues: `matchmaker.sweep-inputs` (cron every 30 minutes, no payload), `matchmaker.refresh-inputs` (one universe, its epoch and the
recording generation the sweep saw), `matchmaker.match` (cron nightly, no payload), `matchmaker.write-room` (one proposed group: its
topic and its people by universe, epoch, account and recording generation; only where the worker holds the rooms grant),
`matchmaker.force-room` (the operator's forced room: account IDs, kept a day; same condition) and `matchmaker.settle` (cron every 15
minutes, and queued after a yes). Use cases: `MATCHMAKER_OPT_IN` and `MATCHMAKER_INVITES` (`read`, `answer`, for the API); for the worker
`REFRESH_MATCHMAKER_INPUTS`, `SWEEP_MATCHMAKER_INPUTS`, `RUN_MATCH` (the pure match), `RUN_NIGHTLY` (the match, then the rooms queued),
`RUN_WRITE_ROOM`, `RUN_SETTLE` and `RUN_FORCE_ROOM`. Rooms provides what the matchmaker may do to a room and nothing more: its
`ENGINE_ROOMS` (inside a person's own scope: the cards of rooms, and letting people in, opening a forming room), its `ENGINE_LIFECYCLE`
(no scope: store a forming room, delete it, rest and delete quiet ones, list the open rooms below a number) and `WRITE_ENGINE_ROOM` (the
model call). Settings, all read by the worker (`KS_MATCHMAKER_OPEN_AT` also by the API): `KS_MATCHMAKER_MIN_GROUP` (4),
`KS_MATCHMAKER_MAX_GROUP` (8), `KS_MATCHMAKER_MAX_ENGINE_ROOMS` (3), `KS_MATCHMAKER_OPEN_AT` (2), `KS_MATCHMAKER_INVITE_DAYS` (3),
`KS_MATCHMAKER_ROOMS_PER_NIGHT` (5) and `KS_ROOMS_RESTING_DELETE_DAYS` (60).

Operator commands (`apps/worker/src/matchmaker-operator.ts`): `matchmaker run-now` queues tonight's match now, and `matchmaker force
--accounts a,b,c,d` queues one room for those accounts (dev, stage, ci and local only). The forced room goes through the same match
narrowed to these accounts, so each must be opted in, hold a claimed profile, record, have room for another engine room, and not be
blocked with one another or all friends; only the closeness ranking and the nightly limit are skipped.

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

## What the card and the notice may say

The invitation card and the `match_invite` notice carry the room's name, description, look and topic, how many readers were invited, who
said yes (by name) and the residents. They never carry a reading, a star, a planet other than the room's own topic, a friend or a reason.
`tests/integration/modules/matchmaker-rooms.test.ts` reads every engine-room surface (invitation card, room view, members, list, channels,
sky, notices) for people who each formed two other planets and stars, and fails if any of them appears. A notice that points at a room that
was deleted is no longer shown, but its row stays in the notices table until the person's own deletion or Clear, as every notice does.

## Not done here

- The client: the opt-in sheet, the invitation card, the first visit and the "Tell me when I'm matched" switch (task 3).
- A hook that refreshes a person's inputs when Geography forms a new planet (`GEOGRAPHY_APPLIED`). The 20-hour refresh and the sweep cover
  it; a person who forms a planet is matched the next night after their next refresh.
