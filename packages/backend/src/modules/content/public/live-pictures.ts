import type { LivePicture } from '@knowscroll/scroll-model';
import type { EncounterRef } from '../domain/discovery.js';

export { checkLiveProgram, FORBIDDEN_PROGRAM_WORDS, type ProgramCheck } from '../domain/live-picture/program-check.js';
/** What a client declares to be sent live code pictures (`ClientCapabilities.livePictures`): experience reads it without importing the model. */
export { LIVE_PICTURES_CAPABILITY } from '@knowscroll/scroll-model';
/** A live code program as it is served (re-exported for modules that may not import the model). */
export type { LivePicture };
/**
 * The picture judge (#895, D-477): one strict reading of pictures and text by Claude Sonnet through the shared engine and ledger, under its own
 * role id and cap. A caller builds the harness over `withPictures` (reasoning) and asks `judgePictures`.
 */
export {
  judgePictures,
  PICTURE_JUDGE_ROLE_ID,
  type PictureJudgement,
  type PictureJudgeDependencies,
  type PictureJudgeRequest,
} from '../production/picture-judge.js';
/**
 * The live code generator (#895, D-480): MiniMax writes a program for one picture of a served mechanism Scroll (best of three, repaired from the
 * checker's exact fault lines), the checker (an adapter, `nest-providers`) runs it in a network-blocked Chrome inside the shipped frame under hard
 * time limits, the strict Sonnet judge scores each clean attempt, and the operator stores the winner at or above the gate. The loop and its
 * ports are here; the operator command wires the real ones. See `docs/v2/operations/scroll-production.md` ("Live code pictures").
 */
export {
  boundedOptions,
  DEFAULT_BEST,
  DEFAULT_ROUNDS,
  makeLivePicture,
  MAX_BEST,
  MAX_ROUNDS,
  requestBounds,
  type JudgementSeen,
  type MakeObserver,
  type MakeResult,
  type RoundSeen,
} from '../production/live-picture/make.js';
export { makeHarnessWriter, LIVE_PICTURE_WRITER_ROLE_ID } from '../production/live-picture/writer.js';
export { makeHarnessJudge } from '../production/live-picture/judge.js';
export { LIVE_PICTURE_LIBRARY } from '../production/live-picture/library.js';
export { candidatePictureOf, LIVE_PICTURE_KINDS, sampleOfPicture } from '../production/live-picture/sample.js';
export { LIVE_PICTURE_GATE } from '../domain/live-picture/judge.js';
export { clip as clipFaultText, faultLine } from '../domain/live-picture/faults.js';
export { NO_SPEND } from '../production/live-picture/types.js';
export type { CheckProgram, JudgeProgram, Usage, WriteProgram } from '../production/live-picture/types.js';
/**
 * The live code programs stored for the pictures of one revision (`content.live_pictures`, #895, D-480), the `ready` ones, read on the
 * pool for a lock-free read (experience's `readExposureDocument`, which asks only for a client that declared the capability and only
 * in a world whose switch is on). Shared content: it says nothing of the reader. An empty list for a revision with none.
 */
export type ReadLivePictures = (ref: EncounterRef) => Promise<readonly LivePicture[]>;
export const READ_LIVE_PICTURES = Symbol('content.readLivePictures');
