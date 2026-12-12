import type { z } from 'zod';
import type { MatchmakerOptInSchema } from '@knowscroll/contracts';
import type { PersonalAuthority } from '../identity/public.js';
import type { Result } from './application/ports.js';

/**
 * Matchmaker: the opt-in to being matched into engine rooms, what matching reads of a person, and the nightly pass that groups
 * strangers who read the same thing. Task 1 of Rooms v6 PR 7 stops at proposed groups; writing a room, inviting people, opening it,
 * topping it up and resting it come next.
 */
export type { Result as MatchmakerResult, MatchmakerRefusal, MatchRules } from './application/ports.js';
export type { RefreshInputs, RefreshOutcome, SweepInputs } from './application/refresh-inputs.js';
export type { Match, MatchResult } from './application/match.js';
export type { ProposedGroup, Topic as MatchTopic } from './domain/grouping.js';
export {
  MatchmakerScanJobSchema,
  RefreshInputsJobSchema,
  matchQueue,
  refreshInputsQueue,
  sweepInputsQueue,
  type MatchmakerScanJob,
  type RefreshInputsJob,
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

/** The worker's consumer of `matchmaker.refresh-inputs`. */
export const REFRESH_MATCHMAKER_INPUTS = Symbol('matchmaker.refreshInputs');
/** The worker's consumer of the scheduled `matchmaker.sweep-inputs`. */
export const SWEEP_MATCHMAKER_INPUTS = Symbol('matchmaker.sweepInputs');
/** The worker's consumer of the scheduled `matchmaker.match`. */
export const RUN_MATCH = Symbol('matchmaker.match');
