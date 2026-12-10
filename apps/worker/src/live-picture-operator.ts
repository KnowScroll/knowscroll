import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { ConfigurationError, readContentOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { checkLiveProgram } from '@knowscroll/backend/modules/content';
import {
  listLivePictures,
  putLivePicture,
  retireLivePicture,
} from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

export const LIVE_PICTURE_USAGE =
  'usage: operator.js content live-picture put --asset <uuid> --revision <n> --picture <picture id> --file <take.json> [--score <0-10>] [--model <name>] | content live-picture list [--asset <uuid>] | content live-picture retire --asset <uuid> --revision <n> --picture <picture id>';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
/** A take file is a program (at most 16 000 characters) and a few words; this is the most the command reads. */
const MAX_FILE_BYTES = 256 * 1024;

/** What a prototype take file holds that the store keeps: `{ code, title, controls, ... }`; the plan and the numbers are not stored. */
export interface TakeFile {
  readonly code: string;
  readonly title?: string | undefined;
  readonly controls?: string | undefined;
}

/** Reads the shape of a take file; `undefined` when it is not `{ code: string, ... }`. Never throws on a bad value. */
export function parseTake(text: string): TakeFile | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const take = parsed as { readonly code?: unknown; readonly title?: unknown; readonly controls?: unknown };
  if (typeof take.code !== 'string') return undefined;
  return {
    code: take.code,
    ...(typeof take.title === 'string' ? { title: take.title } : {}),
    ...(typeof take.controls === 'string' ? { controls: take.controls } : {}),
  };
}

const revisionOf = (value: string | undefined): number | undefined => {
  const revision = value === undefined ? Number.NaN : Number(value);
  return Number.isInteger(revision) && revision >= 1 && revision <= 1_000_000 ? revision : undefined;
};

/**
 * `content live-picture put --asset <uuid> --revision <n> --picture <picture id> --file <take.json> [--score <0-10>] [--model <name>]`
 * (#895, D-477): stores a live code program (a prototype take: `{ code, title, controls, ... }`) for one picture of a stored document v3
 * revision. The program is checked first (`checkLiveProgram`: at most 16 000 characters, none of the sixteen words) and refused with its
 * reasons; the revision must be stored, a document v3, and have a picture of that id. A picture has one ready program, so a second put
 * retires the first in the same transaction. Nothing is run and no model is called.
 * `content live-picture list [--asset <uuid>]`: the stored programs, newest first, with their state and facts, never the program.
 * `content live-picture retire --asset <uuid> --revision <n> --picture <picture id>`: the reader draws the fixed picture again.
 *
 * Output is codes and counts: no program text and no file content. Exit status: 0 done, 2 refused or bad usage, 1 failure.
 */
export async function livePictureCommand(
  argv: readonly string[],
  print: Print,
  logEvent: LogEvent,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      options: {
        asset: { type: 'string' },
        revision: { type: 'string' },
        picture: { type: 'string' },
        file: { type: 'string' },
        score: { type: 'string' },
        model: { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage: LIVE_PICTURE_USAGE });
    return 2;
  }
  const [area, command, sub] = args.positionals;
  const { asset, revision, picture, file, score, model } = args.values;
  const usage = (): number => {
    print({ result: 'usage', usage: LIVE_PICTURE_USAGE });
    return 2;
  };
  if (area !== 'content' || command !== 'live-picture' || args.positionals.length !== 3) return usage();
  if (asset !== undefined && !UUID.test(asset)) return usage();
  const assetId = asset?.toLowerCase();
  const pictureId = picture?.trim();
  if (sub === 'list') {
    if (
      revision !== undefined ||
      picture !== undefined ||
      file !== undefined ||
      score !== undefined ||
      model !== undefined
    )
      return usage();
  } else if (sub === 'put' || sub === 'retire') {
    if (assetId === undefined || revisionOf(revision) === undefined || pictureId === undefined || pictureId === '')
      return usage();
    if (sub === 'retire' && (file !== undefined || score !== undefined || model !== undefined)) return usage();
    if (sub === 'put' && (file === undefined || file === '')) return usage();
  } else return usage();

  // Everything that can be refused without a database is refused first.
  let put: Parameters<typeof putLivePicture>[1] | undefined;
  if (sub === 'put' && assetId !== undefined && pictureId !== undefined && file !== undefined) {
    const judgeScore = score === undefined ? undefined : Number(score);
    if (judgeScore !== undefined && !(Number.isFinite(judgeScore) && judgeScore >= 0 && judgeScore <= 10))
      return usage();
    let text: string;
    try {
      if ((await stat(file)).size > MAX_FILE_BYTES) {
        print({ command: 'content live-picture put', result: 'refused', code: 'file_too_large' });
        return 2;
      }
      text = await readFile(file, 'utf8');
    } catch {
      print({ command: 'content live-picture put', result: 'refused', code: 'file_unreadable' });
      return 2;
    }
    const take = parseTake(text);
    if (take === undefined) {
      print({ command: 'content live-picture put', result: 'refused', code: 'file_not_a_take' });
      return 2;
    }
    // A program the check refuses never reaches the database; the store checks again, so no other caller can skip it.
    const checked = checkLiveProgram(take.code);
    if (!checked.ok) {
      print({
        command: 'content live-picture put',
        result: 'refused',
        code: 'program_refused',
        reasons: checked.reasons,
      });
      return 2;
    }
    put = {
      assetId,
      revision: revisionOf(revision) ?? 0,
      pictureId,
      program: take.code,
      title: take.title,
      controls: take.controls,
      model,
      ...(judgeScore === undefined ? {} : { judgeScore: Math.round(judgeScore * 10) / 10 }),
    };
  }

  try {
    const config = readContentOperatorConfig(env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      if (sub === 'list') {
        const stored = await listLivePictures(database.db, { assetId });
        print({ command: 'content live-picture list', count: stored.length, pictures: stored });
        return 0;
      }
      if (sub === 'retire' && assetId !== undefined && pictureId !== undefined) {
        const retired = await retireLivePicture(database.db, {
          assetId,
          revision: revisionOf(revision) ?? 0,
          pictureId,
        });
        print({ command: 'content live-picture retire', result: retired ? 'retired' : 'nothing_ready' });
        return retired ? 0 : 2;
      }
      if (put === undefined) return usage();
      const result = await putLivePicture(database.db, put);
      if (result.kind === 'stored') {
        print({
          command: 'content live-picture put',
          result: 'stored',
          id: result.id,
          ...(result.replaced === undefined ? {} : { retired: result.replaced }),
        });
        return 0;
      }
      print({
        command: 'content live-picture put',
        result: 'refused',
        code: result.reason,
        ...(result.reasons === undefined ? {} : { reasons: result.reasons }),
      });
      return 2;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'live_picture_failed', error });
    return 1;
  }
}
