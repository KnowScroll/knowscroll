-- #1130 Content: an operator withdraws any released Scroll, not only one the release policy released (`content withdraw`).
--
-- Owner: content. Authoritative. `content.release_withdrawals` (0115) keeps who withdrew a revision and when.
-- Two things change. The row points at the revision itself instead of its review, because a Scroll stored before the review gate has no review.
-- And the topic's approval may be 'kept': the operator took one Scroll down, which says nothing about the others of its topic.
-- Query shape: one row by its whole key, inside the withdrawal.
-- Locking: a short lock on a table that only an operator's command writes. The table holds a few rows, so the new key is checked at once.
-- Growth: one row for each withdrawn revision.
-- Retention: as long as the revision.
-- Erasure: none. It holds no person's data, only the operator's shell name, as before.
-- Rollout: every row that was allowed stays allowed. An older process writes the old values, which are still accepted.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- squawk-ignore ban-drop-constraint
alter table content.release_withdrawals drop constraint release_withdrawals_revision_fkey;
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
alter table content.release_withdrawals add constraint release_withdrawals_revision_fkey
  foreign key (asset_id, revision) references content.asset_revisions (asset_id, revision) on delete restrict;

-- squawk-ignore ban-drop-constraint
alter table content.release_withdrawals drop constraint release_withdrawals_approval_check;
-- squawk-ignore constraint-missing-not-valid
alter table content.release_withdrawals add constraint release_withdrawals_approval_check
  check (approval in ('revoked', 'already_revoked', 'never_approved', 'no_topic', 'kept'));

comment on table content.release_withdrawals is 'Scrolls an operator withdrew (D-418, #1130): who, when, and what became of the topic''s approval. The first withdrawal of a revision is kept.';
