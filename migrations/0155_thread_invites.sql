-- #1041 Social: inviting a friend into a thread that has already started (D-510, amends D-046).
--
-- Owner: social. Authoritative.
-- Two columns on the row that already holds a person's place in a thread. invited_at: when they were invited, for the day and
-- the order of their invitation. invited_after_sequence: the thread's newest message then, for the place of the line "Ravi
-- invited Kenji" in the conversation. Both are empty for everybody who was there from the start, and for direct
-- conversations: nothing is backfilled, because nobody was invited later before this.
-- Query shapes: a thread's members are read by its key as before; the thread list orders an invitation by invited_at.
-- Locking: written under the thread's own root, as every change of who is in it.
-- Growth: none. Two values on a row that exists, or on one row more for each friend who is invited, at most nine in a thread.
-- Retention: as the row: kept by Clear, deleted with the account.
-- Rollout: additive. An older process leaves both empty and reads neither.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table social.conversation_members
  add column invited_at timestamptz,
  add column invited_after_sequence bigint;
alter table social.conversation_members
  add constraint conversation_members_invited_later_check check (
    (invited_at is null) = (invited_after_sequence is null)
    and (invited_after_sequence is null or invited_after_sequence between 0 and 9007199254740991)
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table social.conversation_members validate constraint conversation_members_invited_later_check;
