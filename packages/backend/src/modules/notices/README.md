# notices

In-app notices: a short line that tells a person something happened that names them. A notice is never push and never email, and it
holds no message text. Rooms v6 (#962) records the first kind, a mention in a room; later steps record a match invite and a member
joining. The module owns one table, the rule of who is told, and the person's own list of notices.

## Follow one mention

1. Asha sends `hello @ravi` in a room. Rooms stores the message and its mentions, then calls `recordMentionNotices`, which reads each
   named person's setting for the room and which of them blocked Asha, and asks `mentionRecipients` (pure, in this module) who is told.
2. `NOTICES.record` writes one row for each person told, in the same transaction as the message, and calls Social's `TELL_INBOXES` once
   for each recipient. After commit Ravi's own devices get a hint on his inbox scope (his universe and a revision, nothing else) and read
   `notices/read`.
3. The list shows the room's name, Asha's profile, the first words of the message as they stand now, and when it came. If a moderator
   hides the message, or its author's account is deleted, or Ravi leaves or turns the room Off, the notice is no longer shown and no longer
   counted: it never held the words, and Rooms says whether it may still be shown.
4. Opening the room marks its mentions read (`notices/mark-read`); that bumps Ravi's own inbox head, so his other devices clear the badge.

## What a person can do

| Capability                                                                                                                                                                  | Status                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Be left a notice when a member's message names them (not the author, not someone who left, not a room turned Off, not someone who blocked the author)                       | Implemented (CI-verified); not yet seen on dev    |
| Read their own notices, newest first, a page at a time: kind, room, place, who, the first words, when, and whether read                                                      | Implemented (CI-verified); not yet seen on dev    |
| Mark notices read: those named, or every mention of one room                                                                                                                | Implemented (CI-verified); not yet seen on dev    |
| See a count of unread mentions for each room on Talk's room list (at most 99; Rooms asks `NOTICES.unreadMentions`)                                                           | Implemented (CI-verified); not yet seen on dev    |
| A match invite or a member joining leaves a notice (`match_invite`, `member_joined`: the table and the routes accept them; the steps that record them come later)            | Planned                                           |

## What the module owns

| Table             | Holds                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notices.notices` | One row per notice: who it is for (`account_id`), its kind (`mention`, `match_invite`, `member_joined`), the room (a plain ID, no foreign key), for a mention the discussion and message number, the actor (a person's account or a resident's ID), when it came and when it was read (migration 0140) |

It owns no queue and no job. Its use cases are `NOTICE_USE_CASES` (`list`, `markRead`); its recorder is `NOTICES` (`record`,
`unreadMentions`). Rules are in `domain/` (`mentionRecipients`, the preview of a message, the list's cursor), use cases in `application/`
(`notices.ts`), SQL, the erasure declaration and the Nest providers in `adapters/`.

## Rules that matter

- **Who is told.** A person named by a message, who is a current member, is not the author, has not turned the room Off and has not blocked
  the author. The block is read from Social's server-only `READ_BLOCKERS_AMONG` and used only to leave the notice out: nothing the author
  sees changes, and the author never learns of the block. `member_joined` goes only to members whose setting is All messages and
  `match_invite` ignores a room's setting (both come with their steps).
- **No words.** A notice names where the message sits and who wrote it. The list asks Rooms (`READ_NOTICE_SUBJECTS`, bound at the
  composition root) which of a page's notices may still be shown and what the room and message say now. A message that is hidden or has no
  words, a room the person left or came back to, or a room turned Off is not shown and not counted, so nothing about it outlives the
  message. The member and Off checks apply to every kind (a `member_joined` notice also goes when the person leaves); a `match_invite`
  is for a person who is not yet a member, so only the member check is waived for it. The module never reads a room's tables; only Rooms does (`rooms/play-wall.test.ts`).
- **Pages.** One page is at most 20 shown notices, newest first. When some stored notices may not be shown, the page fetches again, up
  to five times, to fill itself, and the cursor names the last stored notice looked at, so a page never repeats or skips one. The unread
  badge looks at the newest 99 unread mentions of each room, so a busy room never crowds out another's badge, and stops at 99 for a room.
- **A blocked person's notices.** A person the reader blocked later is left out of the list and the badge for the reader.
- **Lock order.** `record` is called inside the sender's transaction, after the room's lock and the message rows (see the rooms README,
  "In-app notices"). It takes no lock of its own: it inserts its rows, then writes each recipient's `social.inbox_heads` row last, in
  canonical account order, through `TELL_INBOXES`. It never takes another person's personal root. The read and mark use cases take the
  caller's personal root and their own account gate, then their own rows, and write only their own head.
- **Hint.** One hint for each recipient, after commit, on their own inbox scope. It carries the revision only. A lost hint costs a delay:
  the client also reads on focus.

## Configuration and runtime

None of its own. The API composes it (`noticesProviders`), after Social (`READ_PUBLIC_PEOPLE`, `READ_BLOCKED_AMONG`, `TELL_INBOXES`) and
Rooms (`READ_NOTICE_SUBJECTS`); the worker does not use it.

## Erasure and export

Notices are account-keyed. Selective Clear keeps them: they are communication from other people, like a room, and hold no message text.
Account deletion deletes the notices the person was left and every notice whose actor is that account. The export holds, for the notices
the person was left (newest 2,000, with `truncated`), the kind, the time and whether it was read. It names no room and no other person.

## Failure and recovery

A refused send writes no notice and no hint. A hint that is lost is repaired by the next read. A recipient whose account is deleted
between the check and the insert makes the foreign key fail and the send is retried by the client under the same command; nothing half
written stays.

## Related

- Decision: D-491 (`docs/v2/decisions.md`), the design `docs/v2/design/rooms-v6.md` (part 5) and the client in `apps/client/features/notices/` and `packages/client-core/src/notices.ts`.
- Contracts: `packages/contracts/src/notices.ts` (routes under `/v1/notices/*`, sharing Social's problem family and private cache policy).
- Social ports: `READ_BLOCKERS_AMONG`, `TELL_INBOXES`, `READ_PUBLIC_PEOPLE`, `READ_BLOCKED_AMONG` (`modules/social/README.md`).
- Rooms: the setting, the sender, and `READ_NOTICE_SUBJECTS` (`modules/rooms/README.md`, "In-app notices and the notification setting").
- Tests: `tests/integration/modules/notices.test.ts` and, beside the unit tests in `domain/` and `application/`, the account-deletion and
  erasure tests.
