-- #1033 Social: whether the other person of a direct conversation may see that this person is typing (D-507).
--
-- Owner: social. Authoritative.
-- The switch is a fourth setting on the row that already holds the audience, the availability choice (0059) and
-- SEEN (0078), with its own revision, so the commands never fence each other. Only the switch is stored. That
-- somebody is typing is a live signal: it is never a row, here or anywhere else.
-- Query shapes: unchanged. The settings row is read by its key, in a person's own page and for both people of one
-- conversation when one of them types.
-- Locking: written under the owner's personal root, as the other settings are.
-- Growth: none. Two more values on each existing row, one row per person who ever changed a setting.
-- Retention: as the other settings: kept by Clear (a choice, not exploration history), deleted with the account. The
-- export names the switch in words.
-- Rollout: additive. A person with no row shows when they type (the default). A person who has already turned SEEN off
-- starts with typing off too: somebody who hides when they read is not shown typing without being asked. Between this
-- migration and the new API, an older API that turns SEEN off leaves typing on; the person sees both switches side by
-- side on the same page.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table social.visibility_settings
  add column share_typing boolean not null default true,
  add column typing_revision bigint not null default 1
    check (typing_revision between 1 and 9007199254740991);

-- One row per person who ever changed a setting: few, and once.
update social.visibility_settings
  set share_typing = false
  where not share_read_state;
