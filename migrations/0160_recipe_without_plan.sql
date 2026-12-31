-- #1124 Content: a stored recipe names what a Scroll is about and nothing of its form (D-526).
--
-- Owner: content. A proposal used to carry the plan of the older form: the shape of an essay and what each section was for. The story's own
-- steps decide that now, so a new row holds neither `scroll_v2` nor `scroll_v3`. The check that asked for exactly one of them goes.
-- Existing rows keep what they hold; nothing reads it. The two columns go together with the older writers.
-- Query shape: unchanged.
-- Locking: a short exclusive lock on a table of a few rows; no scan, no rewrite.
-- Growth, retention and erasure: unchanged (0111).
-- Rollout: a process from before this change writes rows with a plan, which stay valid. One that reads a row without a plan refuses to
-- produce it and sends nothing.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- squawk-ignore ban-drop-constraint
alter table content.recipes drop constraint recipes_plan_check;

comment on column content.recipes.scroll_v3 is
  'The plan of the older form a proposal had before D-526. New rows leave it null and nothing reads it.';
