-- #1059 Social and rooms: a reaction can be any emoji (D-516, amends D-147).
--
-- Owner: social and rooms, each its own table. Authoritative.
-- A kind was one of five words. It can now also be one emoji as its own character, or the code of a party emoji
-- (:party-parrot:). The server checks that the emoji exists; these checks are the last line, so that no words are ever stored.
-- Query shapes, locking and keys: unchanged. A person still holds each kind at most once on a message.
-- Growth: at most twenty different kinds on a message (they were five), each once for everybody who can react.
-- Retention and erasure: as before, by account and by message, whatever the kind.
-- Rollout: wider only. An older process never writes an emoji, and leaves one out when it reads: it lists the five by name.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Replaced at once, in this transaction, by one that lets more through.
-- squawk-ignore ban-drop-constraint
alter table social.message_reactions drop constraint message_reactions_kind_check;
alter table social.message_reactions
  add constraint message_reactions_kind_check check (
    kind in ('spark', 'mind_blown', 'ha', 'heart', 'question')
    or kind ~ '^:[a-z]+(-[a-z]+)*:$'
    or (octet_length(kind) between 3 and 64 and kind !~ '[A-Za-z[:space:]]')
  ) not valid;
-- Reactions are few, and every one of today passes, so validating inside this transaction blocks nothing real.
-- squawk-ignore constraint-missing-not-valid
alter table social.message_reactions validate constraint message_reactions_kind_check;

-- squawk-ignore ban-drop-constraint
alter table rooms.message_reactions drop constraint message_reactions_kind_check;
alter table rooms.message_reactions
  add constraint message_reactions_kind_check check (
    kind in ('spark', 'mind_blown', 'ha', 'heart', 'question')
    or kind ~ '^:[a-z]+(-[a-z]+)*:$'
    or (octet_length(kind) between 3 and 64 and kind !~ '[A-Za-z[:space:]]')
  ) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table rooms.message_reactions validate constraint message_reactions_kind_check;
