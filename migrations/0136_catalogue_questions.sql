-- #976 (part of #928, D-490) The question of a subject and of a topic: the words a black hole shows for a galaxy.
--
-- Owner: content. Authoritative. Shared content, not personal data: nothing here has a universe_id or an account column, and
-- nothing is in the erasure registry. A question is one catalogue sentence about a subject or a topic; no person, no words of a
-- person, no count of readers.
-- When a subject becomes a galaxy for a person, its sun becomes a black hole. Its title is the subject's question, and inside it
-- float the questions of its topics, one each (#928, the promotion proposal's section 5). The owner approved the wording and the
-- source: the catalogue, one question per subject and per topic.
-- 1. `content.concept_node_revisions.question`: a nullable text column, one sentence that ends in "?" and is 8 to 120 characters.
--    Only a system or a topic has one; a facet never does. The table cannot see a node's kind, so the planner of a release
--    (`planRelease`, which every release goes through) refuses a question on a facet (`question_on_facet`); this check holds the
--    shape of the text only. A node with no question has null, and shows none. A question is part of a revision, so setting or
--    changing one is a new revision made by a release, like a new label; earlier revisions are never rewritten (a trigger refuses it).
-- 2. The release digest does not cover it. The digest is the identity coverage mappings were decided against, and it holds
--    meanings only (not labels, looks or thresholds); a question changes no meaning, so a release that only sets questions
--    keeps the meanings' digest and no certificate is touched.
-- Existing rows: every existing revision keeps a null question, so nothing is rewritten. The constraint is added NOT VALID (every old
-- row is null, so it holds) and validated in the same step, which scans `content.concept_node_revisions` once (about a hundred rows, a
-- few more per release) under the lock the statement already holds; no statement is near the 60 s timeout.
-- Query shapes: unchanged. The column is read with the rest of the revision row, in the same sequential reads as before, and is
-- not indexed. Locking, growth and retention: those of `content.concept_node_revisions` (0117).
-- Rollout: additive. An older process never names the column: its inserts leave it null and its reads do not select it, so it
-- reads the catalogue exactly as before. Run the new code after this migration, never the other way round.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table content.concept_node_revisions add column question text;

alter table content.concept_node_revisions
  add constraint concept_node_revisions_question_check
  check (question is null or (char_length(question) between 8 and 120 and question like '%?')) not valid;
-- Every existing row has a null question, so the check holds.
-- squawk-ignore constraint-missing-not-valid
alter table content.concept_node_revisions validate constraint concept_node_revisions_question_check;

comment on column content.concept_node_revisions.question is
  'The question of a system or a topic, one sentence ending in "?" (8 to 120 characters), shown by a galaxy''s black hole; null when the node has none. Never set on a facet (the release planner refuses it). Outside the release digest.';
