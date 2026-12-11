import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import {
  LIVE_PICTURES_MAX,
  LIVE_PICTURE_KIT_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  type LivePicture,
} from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { checkLiveProgram } from '../domain/live-picture/program-check.js';
import type { EncounterRef, ReadLivePictures } from '../public.js';

/**
 * The store of live code pictures (#895, D-480, migration 0132, `content.live_pictures`): model-written programs for the pictures
 * of a stored document v3 revision. Shared content, nonpersonal. This file only keeps and reads text; nothing here runs a program
 * (the reader's web client runs it in a sandboxed frame, `packages/ui/src/scroll/picture/README.md`).
 */

/** What an operator (or the generator of the next slice) gives to store one program. */
export interface PutLivePicture {
  readonly assetId: string;
  readonly revision: number;
  readonly pictureId: string;
  readonly program: string;
  readonly title?: string | undefined;
  readonly controls?: string | undefined;
  readonly model?: string | undefined;
  readonly judgeScore?: number | undefined;
  readonly judgeNotes?: string | undefined;
}

export type PutLivePictureResult =
  | { readonly kind: 'stored'; readonly id: string; readonly replaced: string | undefined }
  | {
      readonly kind: 'refused';
      readonly reason: 'program_refused' | 'revision_not_found' | 'not_document_v3' | 'no_such_picture';
      readonly reasons?: readonly string[];
    };

/** One stored program as an operator lists it: the identity and the facts, never the program text. */
export interface LivePictureListing {
  readonly id: string;
  readonly assetId: string;
  readonly revision: number;
  readonly pictureId: string;
  readonly status: 'ready' | 'retired';
  readonly kitVersion: string;
  readonly characters: number;
  readonly model: string | null;
  readonly judgeScore: number | null;
  readonly title: string | null;
  readonly createdAt: string;
  readonly retiredAt: string | null;
}

const text = (value: string | undefined, max: number): string | null => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? null : trimmed.slice(0, max);
};

/**
 * Stores a program for one picture of a stored revision. It is refused when the program fails the store-time check, when the
 * revision is not stored, is not a document v3, or has no picture of that id. A picture has at most one ready program: the one
 * it had is retired in the same transaction, so the reader moves from the old program to the new in one step and never sees none
 * between. Written to the shared database only; the revision's document is read, never changed.
 */
export async function putLivePicture(db: Kysely<Database>, input: PutLivePicture): Promise<PutLivePictureResult> {
  const checked = checkLiveProgram(input.program);
  if (!checked.ok) return { kind: 'refused', reason: 'program_refused', reasons: checked.reasons };
  return withTransaction(db, 'content.live-picture-put', async (trx): Promise<PutLivePictureResult> => {
    const { rows } = await sql<{ document_version: string; pictures: unknown }>`
      select document_version, document -> 'pictures' as pictures from content.asset_revisions
      where asset_id = ${input.assetId}::uuid and revision = ${input.revision}`.execute(trx);
    const revision = rows[0];
    if (revision === undefined) return { kind: 'refused', reason: 'revision_not_found' };
    if (revision.document_version !== SCROLL_DOCUMENT_V3_SCHEMA_VERSION)
      return { kind: 'refused', reason: 'not_document_v3' };
    const pictures: unknown = revision.pictures;
    const named =
      Array.isArray(pictures) &&
      pictures.some((picture) => (picture as { readonly id?: unknown } | null)?.id === input.pictureId);
    if (!named) return { kind: 'refused', reason: 'no_such_picture' };
    const id = randomUUID();
    const retired = await sql<{ id: string }>`
      update content.live_pictures set status = 'retired', retired_at = now()
      where asset_id = ${input.assetId}::uuid and revision = ${input.revision}
        and picture_id = ${input.pictureId} and status = 'ready' returning id`.execute(trx);
    await sql`
      insert into content.live_pictures
        (id, asset_id, revision, picture_id, program, kit_version, title, controls, model, judge_score, judge_notes)
      values (${id}::uuid, ${input.assetId}::uuid, ${input.revision}, ${input.pictureId}, ${input.program},
        ${LIVE_PICTURE_KIT_VERSION}, ${text(input.title, 160)}, ${text(input.controls, 160)}, ${text(input.model, 80)},
        ${input.judgeScore ?? null}, ${text(input.judgeNotes, 4000)})`.execute(trx);
    return { kind: 'stored', id, replaced: retired.rows[0]?.id };
  });
}

/** Retires the ready program of a picture, so the reader draws the fixed picture again. `false` when there was none. */
export async function retireLivePicture(
  db: Kysely<Database>,
  target: { readonly assetId: string; readonly revision: number; readonly pictureId: string },
): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`
    update content.live_pictures set status = 'retired', retired_at = now()
    where asset_id = ${target.assetId}::uuid and revision = ${target.revision}
      and picture_id = ${target.pictureId} and status = 'ready' returning id`.execute(db);
  return rows.length > 0;
}

/** The stored programs, newest first, ready and retired; of one asset when named. At most 500. No program text. */
export async function listLivePictures(
  db: Kysely<Database>,
  options: { readonly assetId?: string | undefined },
): Promise<readonly LivePictureListing[]> {
  const { rows } = await sql<{
    id: string;
    asset_id: string;
    revision: number;
    picture_id: string;
    status: 'ready' | 'retired';
    kit_version: string;
    characters: number;
    model: string | null;
    judge_score: string | null;
    title: string | null;
    created_at: Date;
    retired_at: Date | null;
  }>`
    select id, asset_id, revision, picture_id, status, kit_version, char_length(program) as characters, model,
      judge_score::text as judge_score, title, created_at, retired_at
    from content.live_pictures
    where (${options.assetId ?? null}::uuid is null or asset_id = ${options.assetId ?? null}::uuid)
    order by created_at desc, id limit 500`.execute(db);
  return rows.map((row) => ({
    id: row.id,
    assetId: row.asset_id,
    revision: row.revision,
    pictureId: row.picture_id,
    status: row.status,
    kitVersion: row.kit_version,
    characters: row.characters,
    model: row.model,
    judgeScore: row.judge_score === null ? null : Number(row.judge_score),
    title: row.title,
    createdAt: row.created_at.toISOString(),
    retiredAt: row.retired_at === null ? null : row.retired_at.toISOString(),
  }));
}

/**
 * The ready programs of one revision, as they are served to a client that can run them (`ReadLivePictures`). Read on the pool, no
 * lock. A picture with no ready program is simply not in the list, and a revision with none gives an empty list.
 */
export const makeReadLivePictures =
  (db: Kysely<Database>): ReadLivePictures =>
  async (ref: EncounterRef): Promise<readonly LivePicture[]> => {
    const { rows } = await sql<{
      picture_id: string;
      program: string;
      kit_version: string;
      title: string | null;
      controls: string | null;
    }>`
      select picture_id, program, kit_version, title, controls from content.live_pictures
      where asset_id = ${ref.assetId}::uuid and revision = ${ref.assetRevision} and status = 'ready'
      order by picture_id limit ${LIVE_PICTURES_MAX}`.execute(db);
    return rows.map((row) => ({
      pictureId: row.picture_id,
      program: row.program,
      kitVersion: row.kit_version,
      ...(row.title === null ? {} : { title: row.title }),
      ...(row.controls === null ? {} : { controls: row.controls }),
    }));
  };
