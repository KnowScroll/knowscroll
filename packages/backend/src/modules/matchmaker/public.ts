import type { z } from 'zod';
import type { MatchInviteAnsweredSchema, MatchInvitesSchema, MatchmakerOptInSchema } from '@knowscroll/contracts';
import type { PersonalAuthority } from '../identity/public.js';
import type { Result } from './application/ports.js';

/**
 * Matchmaker: the opt-in to being matched into engine rooms, what matching reads of a person and remembers for them, the nightly pass
 * that groups strangers who read the same thing, and the life of the engine room that follows: the room written for a group, the
 * invitations and their answers, opening at two yeses, topping up, resting and deleting. The room's own rows are Rooms'; the
 * opt-in, the inputs, what matching remembers and the invitations are Matchmaker's, keyed by universe.
 */
export type {
  Result as MatchmakerResult,
  MatchmakerRefusal,
  LifecycleRules,
  MatchRules,
  PersonRef,
  ReadHasRooms,
} from './application/ports.js';
export type { RefreshInputs, RefreshOutcome, SweepInputs } from './application/refresh-inputs.js';
export type { Match, MatchOptions, MatchResult } from './application/match.js';
export type { Nightly, NightlyResult } from './application/nightly.js';
export type { WriteRoom, WriteRoomOutcome } from './application/write-room.js';
export type { Settle, SettleResult } from './application/settle.js';
export type { ForceRoom, ForceOutcome } from './application/force.js';
export type { ProposedGroup, Topic as MatchTopic } from './domain/grouping.js';
export {
  ForceRoomJobSchema,
  MatchmakerScanJobSchema,
  RefreshInputsJobSchema,
  WriteRoomJobSchema,
  forceRoomQueue,
  matchQueue,
  refreshInputsQueue,
  settleQueue,
  sweepInputsQueue,
  writeRoomQueue,
  type ForceRoomJob,
  type MatchmakerScanJob,
  type RefreshInputsJob,
  type WriteRoomJob,
} from './events.js';

/**
 * The person's own opt-in. Every method takes the caller's claimed authority and an unparsed body and rechecks authority itself.
 * No answer says anything of how a person is matched: it carries two switches and whether a profile is claimed.
 */
export interface MatchmakerOptInUseCases {
  /** The caller's opt-in and whether they can turn matching on. Writes nothing. */
  read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchmakerOptInSchema>>>;
  /** Turns matching or the "Tell me when I'm matched" switch on or off; refused with `profile_required` for matching without a claimed profile. */
  set(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchmakerOptInSchema>>>;
}
export const MATCHMAKER_OPT_IN = Symbol('matchmaker.optIn');

/**
 * The person's own invitations to engine rooms and their answers (v6 5.3). Every method takes the caller's claimed authority and an
 * unparsed body and rechecks authority itself. The card carries only the room's own words, look and topic, how many readers were
 * invited, who said yes and the residents: never anyone's reads, stars or planets, and never a reason.
 */
export interface MatchmakerInviteUseCases {
  /** The invitations that wait for the caller. Writes nothing. */
  read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchInvitesSchema>>>;
  /** Yes asks to join (the room opens at two yeses, in this transaction); no puts the card away. The same answer again changes nothing. */
  answer(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchInviteAnsweredSchema>>>;
}
export const MATCHMAKER_INVITES = Symbol('matchmaker.invites');

/** The worker's consumer of the scheduled `matchmaker.match`: the match, then one room written for each of the first groups. */
export const RUN_NIGHTLY = Symbol('matchmaker.nightly');
/** The worker's consumer of `matchmaker.write-room`. Registered only where the worker holds the rooms grant. */
export const RUN_WRITE_ROOM = Symbol('matchmaker.writeRoom');
/** The worker's consumer of the scheduled `matchmaker.settle`. */
export const RUN_SETTLE = Symbol('matchmaker.settle');
/** The worker's consumer of `matchmaker.force-room`. Registered only where the worker holds the rooms grant. */
export const RUN_FORCE_ROOM = Symbol('matchmaker.forceRoom');

/** `ReadHasRooms`. */
export const READ_HAS_ROOMS = Symbol('matchmaker.readHasRooms');

/** The worker's consumer of `matchmaker.refresh-inputs`. */
export const REFRESH_MATCHMAKER_INPUTS = Symbol('matchmaker.refreshInputs');
/** The worker's consumer of the scheduled `matchmaker.sweep-inputs`. */
export const SWEEP_MATCHMAKER_INPUTS = Symbol('matchmaker.sweepInputs');
/** The match alone, queuing no room: what the nightly pass and a forced room build on. */
export const RUN_MATCH = Symbol('matchmaker.match');
