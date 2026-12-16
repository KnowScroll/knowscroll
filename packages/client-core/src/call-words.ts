import type { ThreadCall } from '@knowscroll/contracts';

/** The letter a call's option wears: A, B or C. */
export const optionLetter = (option: number): string => String.fromCharCode(65 + option);

/** "Before Part 2": which part the call comes before. */
export const callPartLabel = (call: Pick<ThreadCall, 'part'>): string => `Before Part ${String(call.part)}`;

/**
 * The line under a call, in words (T3 "2 of 4 have called · answers stay hidden until you call"). It counts people who
 * called and says what the person is waiting for, never who is slow and never who picked what before the reveal.
 */
export function callSummaryWords(call: ThreadCall): string {
  const counted =
    call.called === 0 ? 'Nobody has called yet' : `${String(call.called)} of ${String(call.of)} have called`;
  switch (call.stage) {
    case 'open':
      return `${counted} · answers stay hidden until you call`;
    case 'locked':
      return `${counted} · answers show once everyone who shares where they are has finished Part ${String(call.part)}, or after two days`;
    case 'closed':
      return call.reason === 'revealed'
        ? `${counted} · revealed without you`
        : `${counted} · you started this part, so it is not a guess now`;
    case 'revealed':
      return `${counted} · revealed together`;
  }
}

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
export function callTagWords({ stage }: Pick<ThreadCall, 'stage'>): string | undefined {
  return { open: 'Call it', locked: 'Called', revealed: 'Revealed', closed: undefined }[stage];
}

/**
 * The bar over the message box (T3 "Call it · 2 of 4 in"). Only a call the person can still act on or
 * is waiting on has one: a closed call has nothing to offer, and a revealed one says so.
 */
export function callChipWords(call: ThreadCall): string | undefined {
  switch (call.stage) {
    case 'open':
      return `Call it first · ${String(call.called)} of ${String(call.of)} in`;
    case 'locked':
      return 'Called · waiting for the party';
    case 'revealed':
      return 'Revealed';
    case 'closed':
      return undefined;
  }
}

/**
 * What the reveal says of the person's own call and of the party: "Called it!" or "Plot twist!", and how many called
 * it right ("+1 for 3 of you"). A wrong call is a twist, never a loss: it shows no minus and no count of misses.
 */
export function revealWords(call: Extract<ThreadCall, { stage: 'revealed' }>): {
  title: string;
  spark: string | undefined;
} {
  if (!call.right) return { title: 'Plot twist!', spark: undefined };
  return {
    title: 'Called it!',
    spark: call.rightCount > 1 ? `+1 for ${String(call.rightCount)} of you` : '+1 spark',
  };
}

/** A call as this device remembers having opened it: the part and the exact revision, never a pick. */
export const callKey = (call: Pick<ThreadCall, 'part' | 'assetId' | 'assetRevision'>): string =>
  `${String(call.part)}@${call.assetId}@${String(call.assetRevision)}`;

/** The first revealed call this device has not shown yet: the thread opens it on its own when it arrives. */
export function unseenReveal(calls: readonly ThreadCall[], seen: ReadonlySet<string>): ThreadCall | undefined {
  return calls.find((call) => call.stage === 'revealed' && !seen.has(callKey(call)));
}

/** The reader's own shared place in the thread: a part, and whether they finished it. Absent while they hide or have none. */
export interface OwnPlace {
  readonly part: number;
  readonly state: 'on' | 'finished';
}

/**
 * The reveal the thread opens by itself (D-389): only one the reader's own shared place says they finished the part of
 * (on a later part, or finished that one), because a member who hides their place or has none does not hold a reveal
 * (D-155) and is not shown it unasked. Of several unseen reveals only the newest (the latest part) opens; the others stay
 * on the bar. Nothing when the reader shares no place.
 */
export function revealToOpen(
  calls: readonly ThreadCall[],
  seen: ReadonlySet<string>,
  own: OwnPlace | undefined,
): ThreadCall | undefined {
  if (own === undefined) return undefined;
  const finished = (part: number) => own.part > part || (own.part === part && own.state === 'finished');
  return calls
    .filter((call) => call.stage === 'revealed' && !seen.has(callKey(call)) && finished(call.part))
    .toSorted((left, right) => right.part - left.part)[0];
}

/**
 * The call the bar above the composer offers: the first one the person can still make, else the first they are waiting
 * on, else the first reveal they have not opened on this device. Nothing once every call is closed or its reveal was
 * seen, so the bar never nags. `seen` is this device's own memory and is never sent.
 */
export function callForBar(calls: readonly ThreadCall[], seen: ReadonlySet<string>): ThreadCall | undefined {
  return (
    calls.find((call) => call.stage === 'open') ??
    calls.find((call) => call.stage === 'locked') ??
    unseenReveal(calls, seen)
  );
}
