import type { PersonalScopeTx } from '../../../identity/public.js';
import type { StarSources } from '../sky-ports.js';
import type { StarAct } from '../../domain/sky.js';
import type { RoomLock } from './rooms.js';

// --- The sky and debates (migration 0085) ------------------------------------------

/** The act of a stored star: a Useful answer or a closed debate. */
export type StarActName = StarAct;

export interface StarRecord {
  readonly starId: string;
  readonly act: StarAct;
  readonly sourceKey: string;
  readonly at: Date;
  readonly day: string;
  readonly constellationNo: number;
}

export interface ConstellationRow {
  readonly no: number;
  readonly completedAt: Date;
  readonly candidates: readonly [string, string, string];
  readonly voteClosesAt: Date;
  readonly name: string | null;
}

/** What a station needs of a room's sky, read without a room lock. */
export interface SkyFigures {
  readonly stars: number;
  /** The latest finished constellation has a name. */
  readonly latestIsNamed: boolean;
  readonly latestName: string | undefined;
}

/**
 * The room's stars and constellations. A star names no account. `lock` takes the room's sky lock, the last lock of a
 * transaction: the daily count, the unique insert and the constellation check that follow are exact under it.
 */
export interface SkyStore {
  lock(lock: RoomLock): Promise<void>;
  hasStar(lock: RoomLock, act: StarActName, sourceKey: string): Promise<boolean>;
  starsOn(lock: RoomLock, day: string): Promise<number>;
  starTotal(lock: RoomLock): Promise<number>;
  insertStar(lock: RoomLock, star: StarRecord): Promise<void>;
  latestStars(
    lock: RoomLock,
    limit: number,
  ): Promise<readonly { act: StarActName; sourceKey: string; day: string; constellation: number }[]>;
  /**
   * The rows that stars of these acts point at: the marked answers. Read only for a sky read, which has no star's account to give:
   * a star holds none, so who wrote an answer is found from the message itself (D-341).
   */
  sources(lock: RoomLock, keys: { readonly answers: readonly string[] }): Promise<StarSources>;
  /**
   * Where each of these messages stands among the stars of its constellation, for the answers that earned one (D-346): the
   * first star of a constellation is place 1. A message that earned none is absent.
   */
  placesOf(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  constellations(lock: RoomLock): Promise<readonly ConstellationRow[]>;
  insertConstellation(lock: RoomLock, row: Omit<ConstellationRow, 'name'>): Promise<void>;
  name(lock: RoomLock, no: number, name: string, at: Date): Promise<void>;
  /** Votes for each of the three names of constellation `no`. */
  votes(lock: RoomLock, no: number): Promise<readonly [number, number, number]>;
  yourVote(lock: RoomLock, no: number, accountId: string): Promise<0 | 1 | 2 | undefined>;
  setVote(lock: RoomLock, no: number, accountId: string, candidate: 0 | 1 | 2, now: Date): Promise<void>;
  /**
   * Deletes what a member contributed here that is theirs to take back when they leave or are removed: their votes on
   * constellation names and debates. A star they earned has no account and stays.
   */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
  /** The sky of each of these rooms, for the stations of a map. */
  figures(scope: PersonalScopeTx, roomIds: readonly string[]): Promise<ReadonlyMap<string, SkyFigures>>;
}

export interface DebateRow {
  readonly discussionId: string;
  readonly sides: readonly [string, string];
  readonly closesAt: Date;
  readonly state: 'open' | 'closed';
  readonly winner: 'a' | 'b' | null;
}

export interface DebateStore {
  insert(
    lock: RoomLock,
    debate: { discussionId: string; sides: readonly [string, string]; closesAt: Date },
  ): Promise<void>;
  load(lock: RoomLock, discussionId: string, rowLock: 'none' | 'share'): Promise<DebateRow | undefined>;
  tally(lock: RoomLock, discussionId: string): Promise<{ readonly a: number; readonly b: number }>;
  yourVote(lock: RoomLock, discussionId: string, accountId: string): Promise<'a' | 'b' | undefined>;
  setVote(lock: RoomLock, discussionId: string, accountId: string, side: 'a' | 'b', now: Date): Promise<void>;
  /**
   * Closes every open debate of the room whose time has come, and answers the ones this call closed with their tallies,
   * so each earns its star once even when two members' commands meet it together.
   */
  closeDue(
    lock: RoomLock,
    now: Date,
    decide: (tally: { readonly a: number; readonly b: number }) => { readonly winner: 'a' | 'b' | undefined },
  ): Promise<readonly { readonly discussionId: string; readonly voters: number }[]>;
}
