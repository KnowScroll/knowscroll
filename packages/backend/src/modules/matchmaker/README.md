# matchmaker

Opt-in matching (Rooms v6, #965, design 5.3). A person who says yes is put, by code, into a small closed engine room with strangers who
read the same thing. This module owns the opt-in, a per-person copy of what matching may read, the invitations a written room sends, and
the jobs that refresh the copy and group the people, write a room, send the invitations, open the room at two yeses, top it up and rest
it.

## Follow one night

1. Mira turns matching on in Settings (`POST /v1/matchmaker/opt-in`). It needs Rooms and a claimed sharing profile. The opt-in row says she
   is on and that her inputs are due now. The opt-in's two routes are always on, also without Rooms (D-522): steps 2 and 3 go on then, so
   she can still read her yes and turn it off, but not on again.
2. Every half hour `matchmaker.sweep-inputs` looks at the opted-in people whose inputs are due and hands each universe to a
   `matchmaker.refresh-inputs` job (and moves the next look 30 minutes on, a lease).
3. The refresh enters Mira's own personal scope as the system actor `matchmaker.refresh`. If her reading is not being recorded, it stops,
   keeps nothing new and looks again in a day. Otherwise it reads her map through Geography's public `READ_GEOGRAPHY_SCENE_INPUT` and
   stores the library topics of her factual planets and the library systems of her factual stars in `matchmaker.inputs`. Her next look is 20
   hours on.
4. At 21:30 UTC (03:00 in India) `matchmaker.match` runs. It reads one pool: the opted-in people, active, not being cleared and recording,
   whose inputs are under 48 hours old and name a planet, at most 5,000 of them (those without Rooms are then left out, `READ_HAS_ROOMS`, D-522), those **considered longest ago first** (never considered
   first, then by universe), and then says they were considered (`opt_ins.last_considered_at`), so a pool larger than one pass reads is read
   over successive nights and not always the same first 5,000. It groups them (`domain/grouping.ts`). For every person in a proposed group it
   enters that person's own scope as the system actor `matchmaker.match` and checks them again (still opted in, still recording, a claimed
   profile, room for another engine room) and reads their side of the pairs in the group: who they blocked, who blocked them, who their
   friends are, which engine rooms they are in, left or were removed from, and which topics matching itself remembers for them (below).
   What it learns changes the grouping, which runs again,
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
   General, look, cast and `made_for`, the number of people who still qualified when it was written. Each person is then asked in, in their
   own scope: an invitation that lasts `KS_MATCHMAKER_INVITE_DAYS` (3) and a `match_invite` notice unless they turned "Tell me when I'm
   matched" off. If fewer than `KS_MATCHMAKER_OPEN_AT` (2) could be asked in, the room is deleted again. **A redelivery** (a crash after
   the room was stored, or part way through the invitations) looks the room up by its ID, which follows from the job, *before* anything
   else: a stored room is not written again (the model run is closed, so a second writing would fail, and would be paid for), and whoever
   has no invitation yet is asked now; a room that is deleted, resting or closed ends the job with nothing done. A person whose root is
   busy (`SCOPE_BUSY`) does not stop the others: they are counted as `busy` and left for the next delivery, or for the top-up once the
   room is open.
7. A person sees the invitation as a card (`POST /v1/matchmaker/invites/read`): the room's name, description and look, its
   topic and title, "N readers", how many said yes and who (by name), and the residents with what each role does. They answer yes or no
   (`POST /v1/matchmaker/invites/answer`). The second yes opens the room in the same transaction: its status becomes `open`, everyone who
   said yes becomes a member, and the residents' welcome is looked at as soon as someone is here. A later yes joins an open room while the
   invitation lasts and the room has room (at most 8). A yes whose invitation has lapsed is neither counted nor let in. A "not now" may
   still become a yes until the invitation lapses, **if the person has a place**: the rooms they are in and their other waiting
   invitations must be below the limit (`limit_reached`, which the card says in words), because a "not now" freed their place and they
   may have been asked elsewhere since. A yes is never taken back (a member leaves the room itself). Words the card can say instead of
   the Join button: "This room is full now" (open, no place left) and "This room is no longer open to you" (someone in it is in a block
   with the person, either way: it never says who or which way).
   **Blocks after the match.** The card's "who said yes" leaves out anyone the person blocked or who blocked them
   (`READ_BLOCKED_AMONG` and `READ_BLOCKERS_AMONG`; the second only decides and is never shown, and the count is of the people shown).
   At admit (`application/admit.ts`, `domain/admission.ts`) a yes-sayer in a block, either way, with someone in the room, or with a
   yes-sayer let in before them, is not let in: the answer is kept, and the room, if it is not open, opens only for as many as can sit
   together. Only the blocks the person in scope is part of can be read from their scope, so an open room lets in only that person, and
   two other yes-sayers' pair is judged when one of them answers. **"Not now" and left rooms.** A "not now" keeps that topic from the
   person for `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS` (30); the topic of a room they leave or are removed from is kept from them for good
   (`matchmaker.avoided_topics`, see What the module owns).
8. `matchmaker.settle` (cron every 15 minutes, and queued ten seconds after a yes) does the rest, step by step, each from the state it
   expects (`application/settle.ts`): it opens a room two people said yes to at the same moment, so neither saw the other's yes (a room
   nobody is in yet, with two live yeses; the same admit as an answer, so a lapsed yes or a blocked pair does not open it); deletes
   a `forming` room whose invitations all lapsed with nobody in, with its invitations, so nothing is left once the purge has run; rests
   an open room with no message by a person for 21 days (`RULES.engine.restAfterDays`); deletes a room that rested for
   `KS_ROOMS_RESTING_DELETE_DAYS` (60); and tops up an open room that has fewer than `KS_MATCHMAKER_MIN_GROUP` (4) people, counting
   invitations that wait, with one newly matched person on the room's topic: qualified like any other, not blocked with a member, not a
   friend of everyone in it (the room must keep a pair of strangers), and never someone who left or was removed from a room on that
   topic. A resting room is never topped up, never invited to and has no residents; a member's message wakes it (a rule in Rooms'
   `kinds.ts`, `wakeOnMessage`, so the owner can flip it). **Without Rooms** (feature control, D-522) a room is hidden and never
   deleted: while none of its people has the feature (its members; for a forming room, those whose invitation waits), every settle
   first starts its days and its invitations again and then leaves it alone, so it neither rests, lapses nor goes, and it has its full
   21, 60 or 3 days before it when one of them has Rooms again. An invitation to somebody who has Rooms is not renewed, also when the
   room is hidden: it ends after its 3 days like any other. A room or invitation that is locked at that moment waits for the next settle;
   the steps that rest and delete leave hidden rooms out by their IDs, so that never costs a room.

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
| A no that becomes a yes needs a place: rooms they are in plus other waiting invitations stay below the limit                                                          | `domain/lifecycle.ts` (`canTakePlace`), `application/invites.ts` |
| A yes-sayer in a block, either way, with someone in the room or let in before them is not let in; their yes is kept                                                    | `domain/admission.ts`, `application/admit.ts`              |
| A lapsed yes is not counted and not let in                                                                                                                            | `application/admit.ts` (`liveYes`), the settle's `readyRooms` |
| Never a person on a topic of a room they left or were removed from (for good, even after the room is purged), nor on one they said "Not now" to for 30 days           | `matchmaker.avoided_topics`, `application/visit.ts`, `invite.ts` |
| What the room writer is told: the topic's title and description only; what it may write is every word checked by code, with one repair                                 | `rooms/application/room-writer.ts` and `room-writer-check.ts` |
| A person whose personal root is busy is left out of that pass, or counted `busy` when a room's invitations go out; any other failure fails the job, which runs again | `application/visit.ts`, `write-room.ts`                    |

## What the module owns

| Table                | Holds                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matchmaker.opt_ins` | One row per universe that said anything: `enabled`, `notify_match` ("Tell me when I'm matched", on by default), when it changed, when the inputs are next due, and `last_considered_at` (when the nightly pool last read the person: the pool's turn) |
| `matchmaker.inputs`  | A disposable copy: `planet_keys` and `system_keys` (library topic and system IDs, at most 200 of each), refreshed from the person's own map. Never returned    |
| `matchmaker.avoided_topics` | The topics matching must not use for a person: a topic of a room they left or were removed from (`lifts_at` null: for good), or one they answered "Not now" to (`lifts_at` 30 days on). Written in the person's own scope by the refresh (left topics, noted while the room still says so, so the memory outlasts the room's purge) and by the answer (a cooldown). A topic and a time, nothing else |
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
model call). Settings, all read by the worker (`KS_MATCHMAKER_OPEN_AT` and `KS_MATCHMAKER_MAX_ENGINE_ROOMS` also by the API, which checks a changed
answer against the limit): `KS_MATCHMAKER_MIN_GROUP` (4), `KS_MATCHMAKER_MAX_GROUP` (8), `KS_MATCHMAKER_MAX_ENGINE_ROOMS` (3),
`KS_MATCHMAKER_OPEN_AT` (2), `KS_MATCHMAKER_INVITE_DAYS` (3), `KS_MATCHMAKER_ROOMS_PER_NIGHT` (5) and `KS_ROOMS_RESTING_DELETE_DAYS`
(60); and, read by the API alone, `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS` (30).

Operator commands (`apps/worker/src/matchmaker-operator.ts`): `matchmaker run-now` queues tonight's match now, and `matchmaker force
--accounts a,b,c,d` queues one room for those accounts (dev, stage, ci and local only). The forced room goes through the same match
narrowed to these accounts, so each must be opted in, hold a claimed profile, record, have room for another engine room, and not be
blocked with one another or all friends; only the closeness ranking and the nightly limit are skipped. The command only sends a job
(`matchmaker.force-room`); it writes no room itself. It logs how many accounts it named and what came of it, never which accounts.

The three room commands are Rooms' (`apps/worker/src/rooms-operator.ts`, `rooms/adapters/engine-operator.ts`) and work on an engine room only,
in every world: `rooms hide-message --room --message`, `rooms remove-person --room --account` (the person is never matched on that topic
again) and `rooms close --room` (a closed room is read-only and no longer one of anybody's 3). The operator looks after engine rooms, so reports
reach the operator. Each is recorded as the event `rooms.operator_action` with who ran it.

## What the room says of itself

- **Made for N readers.** `rooms.rooms.made_for` is set once, when the room is written. The first line of General says "Room opened · made for 5
  readers" from it, every time the room is opened. The invitation card says "N readers" from the invitations sent. The two can differ by one
  if a person stopped qualifying between the check and their own invitation, because that check is made again, alone, in their own scope.
- **Joined Tuesday.** The members read of an engine room carries when each person joined. The client says "joined today", "joined yesterday",
  a weekday within six days, else a date. Only an engine room does.
- **Add friend.** The people panel of an engine room reads the pair with each person first (`readFriendOffer`) and draws "Add friend" only for
  someone who is not a friend and not blocked either way. It sends Social's existing friend request (`sendFriendRequest`). Matchmaker
  adds no Social port.

## What a person can do

| Capability | Status |
| --- | --- |
| Turn matching on (a claimed profile needed) or off; turning it off stops new invitations and forgets the inputs, rooms and invitations stay | Implemented (unit and integration tests) |
| Turn "Tell me when I'm matched into a new room" on or off, whether or not matching is on | Implemented |
| Read their waiting invitations and say yes or Not now; the second yes opens the room | Implemented |
| Join an open room that is short of people while the invitation lasts | Implemented |
| Be topped up into an open room below four; leave any room; block or report anyone | Implemented (leave and block are Rooms' and Social's) |
| Write in a resting room to wake it | Implemented (`wakeOnMessage`, the owner's answer of 12 December) |
| See "made for N readers", "joined <weekday>" and Add friend in an engine room | Implemented |
| Operator: run the match now, force a room for named accounts (not live), hide a message, remove a person, close an engine room | Implemented |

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
- Rooms answers one question for the matchmaker, in the person's own scope: how many engine rooms they are in, the topics of the
  ones they are in, left or were removed from, and which of those they left or were removed from (`READ_ENGINE_STANDING`). It names no
  room, member, message or time.

### The one place matching reads across universes

Two jobs read other people's rows of `matchmaker.inputs`, and neither is in a personal scope: the nightly pool (`poolStore.readPool`) and
the settle's top-up, which reads the same pool for candidates on a room's topic. They read **only this module's own tables**
(`opt_ins` and `inputs`, with the universe's status and recording state from Identity, to leave out someone who is not active), never
Geography, and nothing else crosses universes. This is allowed because a cross-person job may read only its own module's table, and
`matchmaker.inputs` is exactly that: the opted-in person's own copy of what matching may read, made inside their own scope while their
reading is recorded, and erased by Clear and account deletion with the rest of their rows. What only the person's own scope can tell
(blocks, friends, engine rooms, what matching remembers of them) is read in that scope, one person at a time, never across people. The
pool's reach is bounded (5,000 people a pass, rotated), and no answer, log or notice carries what it read.

## Erasure

All four tables are keyed by `universe_id`. A Clear and a full erasure delete them and the queued refresh of the universe, so a Clear
also cancels every invitation the person had not answered and forgets the topics matching kept from them, and the person must opt in
again. Room membership is Rooms' and survives a
Clear. Account deletion goes through the same universe eraser; there is nothing account-keyed left. The export holds whether matching is
on and whether the person is told.

## What the card and the notice may say

The invitation card and the `match_invite` notice carry the room's name, description, look and topic, how many readers were invited, who
said yes (by name) and the residents. They never carry a reading, a star, a planet other than the room's own topic, a friend or a reason.
`tests/integration/modules/matchmaker-rooms.test.ts` reads every engine-room surface (invitation card, room view, members, list, channels,
sky, notices) for people who each formed two other planets and stars, and fails if any of them appears. A notice that points at a room that
was deleted is no longer shown, but its row stays in the notices table until the person's own deletion or Clear, as every notice does.

## Lock order

- A person's own work (opt-in, refresh, a visit, an invitation, an answer) takes that person's personal root first, in one scope. An answer
  that opens a room then takes Rooms' shared root for the room (`enterSharedRoot`, the room row `for update`), inside the same scope, and
  marks the invitations joined in the same transaction. The room is always taken after the person and never the other way round.
- The settle's room steps (`restartClocks`, `restQuiet`, `deleteRested`, `deleteForming`, `deleteStaleForming`, `openRoomsBelow`) hold no personal scope. Each
  is one short transaction with a `lock_timeout` of 2 seconds and a `statement_timeout` of 10, taking the room rows with `skip locked` (`restartClocks`
  takes 1,000 rooms in each).
- Nothing holds a lock across the model call. `matchmaker.write-room` visits people (a scope each, released), calls the writer, then stores
  the room in one transaction and asks each person in under their own scope, one at a time.
- Two jobs never hold two people's roots at once. A person whose root is busy (`SCOPE_BUSY`) is left out of that pass and the pass goes on;
  when a room's invitations go out, a busy person is counted and left for the next delivery or the top-up, and the others are asked.
- The nightly stamp (`markConsidered`) is one update of `opt_ins.last_considered_at` and takes no personal root: it writes no content of
  the person's and waits for no one's root.

## Tests and CI

- Unit: `domain/*.test.ts` (grouping, qualify, inputs, lifecycle, admission), `application/*.test.ts` (match, nightly, opt-in, refresh), Rooms'
  `room-writer-check.test.ts`, `engine-lifecycle.test.ts` and `kinds.test.ts`, `wall.test.ts`, `packages/contracts/src/matchmaker.test.ts`.
- Integration (CI only): `tests/integration/modules/matchmaker.test.ts` (opt-in, inputs, paused recording, Clear and account deletion),
  `matchmaker-rooms.test.ts` (writing, invitations, opening, lapse, top-up, rest, wake, erasure of the queued jobs, forcing a room, the
  operator's three room commands, and the privacy wall over every engine-room surface), `rooms-engine-standing.test.ts`, and the shared
  `privacy-clear`, `account-deletion` and `data-export` tests; the simulation lab classifies the queues
  (`tests/integration/simulation/queues.ts`).
- Client: `features/rooms/{matching-sheet,match-invite-card,match-notify-switch,people-panel,member-room}.test.tsx`,
  `features/conversations/talk-matching.test.tsx`, `features/account/account-settings.test.tsx`, and the e2e smoke
  `apps/client/e2e/rooms-matching-smoke.spec.ts` (run in GitHub Actions only).

## Calls the builder made

- Closeness is a tie-break between systems that gather the same number of readers. It never lets a smaller group win and never judges a pair.
- A room the operator closed does not count toward the 3; a resting room does. A closed room's topic stays avoided.
- `matchmaker force` only sends a job (`matchmaker.force-room`); the worker does the match narrowed to those accounts.
- One person is invited to a room each settle, from the first ten candidates that fit.
- A lapsed yes does not count toward opening a room, as well as not being let in. An open room lets in only the person whose answer it is,
  because another waiting yes-sayer's blocks with the people in the room cannot be read from this person's scope.
- A person who left a room is noted at their next refresh (about every 20 hours while opted in and recording), not at the moment they
  leave: Rooms does not tell the matchmaker. A room is purged weeks after it rests, so the note is made long before; a person who is not
  opted in for all those weeks cannot be matched, and has no left topics noted.
- The "This room is no longer open to you" wording says there is a block between the person and someone in the room, and no more. The
  owner asked for it in these words.

## Not done here

- A hook that refreshes a person's inputs when Geography forms a new planet (`GEOGRAPHY_APPLIED`). The 20-hour refresh and the sweep cover
  it; a person who forms a planet is matched the night after their next refresh.
- Matching is not shown to the person in any "why": there is no such surface, on purpose.
