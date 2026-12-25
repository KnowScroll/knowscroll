import type { ThreadCall } from '@knowscroll/contracts';

/** The letter a call's option wears: A, B or C. */
export const optionLetter = (option: number): string => String.fromCharCode(65 + option);

/** "Before Part 2": which part the call comes before. */
export const callPartLabel = (call: Pick<ThreadCall, 'part'>): string => `Before Part ${String(call.part)}`;

/**
 * The top line of the card (D-512): what it is, or how it came out for the person. Not what they expected is never a loss.
 * `covered`: its answers are in and don't show yet, so the line doesn't tell how it came out either.
 */
export function callBandWords(call: ThreadCall, covered = false): string {
  const before = `before Part ${String(call.part)}`;
  if (covered) return `Called · ${before}`;
  switch (call.stage) {
    case 'open':
    case 'closed':
      return `Call it · ${before}`;
    case 'locked':
      return `Called · ${before}`;
    case 'revealed':
      return call.right ? 'Revealed · you called it' : 'Revealed · a plot twist for you';
  }
}

/** How many have called. Never who, and never who hasn't. */
export const callCountWords = ({ called, of }: Pick<ThreadCall, 'called' | 'of'>): string =>
  called === 0 ? 'Nobody has called yet.' : `${String(called)} of ${String(of)} have called.`;

/**
 * When the answers show. "Everyone" is only true when every person in the thread shows where they are: the others are not
 * waited for (D-155). `everyone` is what the list of people says already, so this tells nothing new.
 */
export const callWaitWords = ({ part }: Pick<ThreadCall, 'part'>, everyone: boolean): string =>
  `Answers show once everyone ${everyone ? '' : 'who shares where they are '}has finished Part ${String(part)}, or after two days.`;

/** Why a call can't be made any more. */
export const callClosedWords = ({ reason }: Pick<Extract<ThreadCall, { stage: 'closed' }>, 'reason'>): string =>
  reason === 'started'
    ? 'You started this part, so it isn’t a guess now.'
    : 'The answers were shown before you called.';

/**
 * What the card says when the part's Scroll has a newer revision than the question it shows (D-233), so a call that does
 * not match the Scroll the person is about to read is never a surprise. Nothing when the question is the current one.
 */
export function callUpdateWords(call: Pick<ThreadCall, 'part' | 'updated'>): string | undefined {
  const part = `Part ${String(call.part)}`;
  switch (call.updated) {
    case 'held':
      return `${part} has been updated since your thread started calling. The call keeps the question your thread called on, so everyone answers the same one.`;
    case 'restarted':
      return `${part} has been updated, and the question your thread called on can’t be shown any more. This call asks the new question afresh.`;
    case undefined:
      return undefined;
  }
}

/** The small chip on a part's row of the thread card (D-509). How many are in is on the call's own card. */
export function callTagWords({ stage }: ThreadCall): string | undefined {
  return { open: 'Call it', locked: 'Called', revealed: 'Revealed', closed: undefined }[stage];
}

/** A call as this device remembers having opened it: the part and the exact revision, never a pick. */
export const callKey = (call: Pick<ThreadCall, 'part' | 'assetId' | 'assetRevision'>): string =>
  `${String(call.part)}@${call.assetId}@${String(call.assetRevision)}`;

/** The reader's own shared place in the thread: a part, and whether they finished it. Absent while they hide or have none. */
export interface OwnPlace {
  readonly part: number;
  readonly state: 'on' | 'finished';
}

/** Whether the reader's own shared place says they finished this part: they are on a later one, or finished it. */
export const finishedPart = (own: OwnPlace | undefined, part: number): boolean =>
  own !== undefined && (own.part > part || (own.part === part && own.state === 'finished'));

/**
 * The reveal the thread opens by itself (D-389): only of a part the reader finished, because a member who hides their
 * place or has none does not hold a reveal (D-155) and is not shown it unasked. Only the newest of them (the latest part)
 * opens, and only once; the others stay on their part's row.
 */
export const revealToOpen = (
  calls: readonly ThreadCall[],
  seen: ReadonlySet<string>,
  own: OwnPlace | undefined,
): ThreadCall | undefined => {
  const [newest] = calls
    .filter((call) => call.stage === 'revealed' && finishedPart(own, call.part))
    .toSorted((left, right) => right.part - left.part);
  return newest === undefined || seen.has(callKey(newest)) ? undefined : newest;
};
