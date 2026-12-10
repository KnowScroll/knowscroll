-- #895 Live code pictures (D-480): a model-written interactive program that draws one picture of a Scroll revision instead of
-- the fixed drawing. The reader's web client runs it in a sandboxed frame with no access to the app, the account or the network
-- (`packages/ui/src/scroll/picture/README.md`, "Live pictures"); this table only keeps the text of the program and who made it.
--
-- Owner: content. Authoritative for the programs stored for a revision's pictures; the revision, its document and its pictures stay
-- where they are (`content.asset_revisions`). Shared content, not personal data: nothing here has a universe_id or an account column,
-- and nothing is in the erasure registry. A program is code a model wrote for the Scroll's own paragraphs: it holds no reader's words,
-- no provider answer and no secret.
-- One row per program stored. `picture_id` is the id of a picture in the revision's document (document v3). A picture has at most one
-- `ready` program at a time (the partial unique index below); storing another retires the one it replaces in the same transaction, and
-- `content live-picture retire` retires without replacing, so the reader falls back to the fixed picture. A retired row is kept: it is the
-- record of what was served and why it was replaced. `kit_version` names the pen the program was written and checked against: the
-- client's frame says which pen it carries and runs a program only when they are the same. `model`, `judge_score` and `judge_notes` say
-- who wrote it and how the strict judge scored it (L-2 stores them; the operator's `put` takes the score as an option and may leave them
-- empty). `title` and `controls` are the program's own words (the frame's title, and "Try it: ..." under the picture).
-- Query shapes: the ready programs of one revision (the partial unique index: asset, revision, picture), read by the document request
-- only for a client that declared the capability and only in a world with the switch on; the operator's list of one asset or of all.
-- Growth: a program is at most 16 000 characters; a Scroll has a handful of mechanism pictures; a few hundred rows in all for the library.
-- Retention: kept. Correction/erasure: none; it is shared content. A removed revision takes its programs with it (`content cleanup-old-scrolls`).
-- Rollout: additive. An older process never reads or writes the table, and nothing is served from it unless the world's switch
-- (`KS_LIVE_PICTURES_ENABLED`, dev only) is on and the client declared `livePictures`.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table content.live_pictures (
  id uuid not null,
  asset_id uuid not null,
  revision integer not null,
  picture_id text not null,
  program text not null,
  kit_version text not null,
  title text,
  controls text,
  model text,
  judge_score numeric(3, 1),
  judge_notes text,
  status text not null default 'ready',
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  constraint live_pictures_pkey primary key (id),
  constraint live_pictures_revision_fkey foreign key (asset_id, revision)
    references content.asset_revisions (asset_id, revision) on delete restrict,
  constraint live_pictures_picture_check check (char_length(picture_id) between 1 and 80),
  constraint live_pictures_program_check check (char_length(program) between 1 and 16000),
  constraint live_pictures_kit_version_check check (kit_version ~ '^[a-z0-9][a-z0-9.-]{0,39}$'),
  constraint live_pictures_title_check check (title is null or char_length(title) between 1 and 160),
  constraint live_pictures_controls_check check (controls is null or char_length(controls) between 1 and 160),
  constraint live_pictures_model_check check (model is null or char_length(model) between 1 and 80),
  constraint live_pictures_score_check check (judge_score is null or (judge_score >= 0 and judge_score <= 10)),
  constraint live_pictures_notes_check check (judge_notes is null or char_length(judge_notes) <= 4000),
  constraint live_pictures_status_check check (status in ('ready', 'retired')),
  constraint live_pictures_retired_check check ((status = 'retired') = (retired_at is not null))
);

comment on table content.live_pictures is
  'Model-written interactive programs for the pictures of a document v3 revision, run only in the web client''s sandboxed frame. At most one ready per picture. Shared, nonpersonal.';

create unique index live_pictures_ready on content.live_pictures (asset_id, revision, picture_id) where status = 'ready';
create index live_pictures_asset on content.live_pictures (asset_id, revision, created_at desc);
