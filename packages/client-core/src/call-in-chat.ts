import type { ThreadCall } from '@knowscroll/contracts';
import { callKey, finishedPart, revealToOpen, type OwnPlace } from './call-words';

/** What this device remembers of the calls of a thread, and where the reader is in the series. */
export interface CallMemory {
  /** The reveals that were shown here. */
  readonly seen: ReadonlySet<string>;
  /** The calls, and the covered answers, that were put away here, by `awayKey`. */
  readonly away: ReadonlySet<string>;
  /** The reader's own shared place. */
  readonly own: OwnPlace | undefined;
}

/** The card at the end of the chat now. */
export interface CallThere {
  /** Which part's call it is. */
  readonly part: number | undefined;
  /** The person is choosing in it, or opened it by hand: nothing takes its place. */
  readonly held: boolean;
  /** The reveal they asked to see, by its key. */
  readonly asked: string | undefined;
}

export interface CallInChat {
  readonly call: ThreadCall;
  /** Its answers are in, but the reader hasn't finished the part, as far as their own place says: they show when asked for. */
  readonly covered: boolean;
}

/** A call as it is kept when it is put away. Its covered answers are another thing than the question was. */
export const awayKey = (call: ThreadCall): string =>
  call.stage === 'revealed' ? `${callKey(call)}:answers` : callKey(call);

/**
 * The one call that stands at the end of a thread (D-512). What the person is choosing in stays. A reveal of a part they
 * finished comes before everything else, of several the newest (D-389). Then what stands there already, whatever became of it;
 * the first call they can still make; the first they are waiting for; and a reveal they haven't asked for, covered. A call that
 * was put away comes back only when its answers are in, when its question changes, or by hand.
 */
export function callInChat(
  calls: readonly ThreadCall[],
  { seen, away, own }: CallMemory,
  { part, held, asked }: CallThere,
): CallInChat | undefined {
  const there = calls.find((call) => call.part === part);
  const first = (stage: ThreadCall['stage']) => calls.find((call) => call.stage === stage && !away.has(awayKey(call)));
  const call =
    (held && there?.stage !== 'locked' ? there : undefined) ??
    revealToOpen(calls, seen, own) ??
    there ??
    first('open') ??
    first('locked') ??
    calls.find(
      (call) =>
        call.stage === 'revealed' &&
        !finishedPart(own, call.part) &&
        !seen.has(callKey(call)) &&
        !away.has(awayKey(call)),
    );
  if (call === undefined) return undefined;
  const key = callKey(call);
  return {
    call,
    covered: call.stage === 'revealed' && !seen.has(key) && asked !== key && !finishedPart(own, call.part),
  };
}
