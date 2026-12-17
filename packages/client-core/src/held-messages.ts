/** What every message has here: its place in the chat, and whether it is still there. Places have no holes on the server. */
interface Placed {
  readonly sequence: number;
  readonly status: 'available' | 'unavailable';
}

/**
 * The messages an open chat holds: the newest ones, with everything from some message on, and maybe a part from further back
 * that a search opened (D-511). Between the two is at most one hole, and nothing is shown as if it were whole when it isn't.
 * Both chats use this, the direct one and the thread. Every function gives a new value.
 */
export interface HeldMessages<M extends Placed> {
  /** Everything that is held, oldest first, removed messages included. */
  readonly messages: readonly M[];
  /** The newest part has every message from here on. */
  readonly newestFrom: number;
  /** Where the page before the oldest held message starts; nothing when that is the first of the chat. */
  readonly older: string | undefined;
  readonly gap: MessageGap | undefined;
  /** Changed messages of places that are not held, so that a page that is still on its way can't bring back a removed one. */
  readonly aside: readonly M[];
}

/** The hole: it is after one message and before another, and `cursor` reads on from its older side. */
export interface MessageGap {
  readonly after: number;
  readonly before: number;
  readonly cursor: string;
}

type Continuation = { readonly kind: 'more'; readonly cursor: string } | { readonly kind: 'end' };
/** A page of a chat's history, as both history reads answer it. */
interface HistoryPage<M> {
  readonly messages: readonly M[];
  readonly continuation: Continuation;
  readonly newer?: string | undefined;
}

export const nothingHeld: HeldMessages<never> = {
  messages: [],
  newestFrom: 1,
  older: undefined,
  gap: undefined,
  aside: [],
};

const cursorOf = (continuation: Continuation) => (continuation.kind === 'more' ? continuation.cursor : undefined);

/**
 * Messages by sequence. A tombstone is final: an older page fetched before a deletion must never
 * bring the deleted text back, so an `available` copy never replaces an `unavailable` one. Any
 * other later version replaces the earlier. Works for direct and thread messages alike.
 */
export function mergeMessages<M extends Placed>(existing: readonly M[], incoming: readonly M[]): readonly M[] {
  const bySequence = new Map<number, M>();
  for (const message of existing) bySequence.set(message.sequence, message);
  for (const message of incoming) {
    if (bySequence.get(message.sequence)?.status === 'unavailable' && message.status === 'available') continue;
    bySequence.set(message.sequence, message);
  }
  return [...bySequence.values()].sort((one, two) => one.sequence - two.sequence);
}

/** Whether this place of the chat is held, so that it can be shown with what stands around it. */
export function holds(held: HeldMessages<Placed>, sequence: number): boolean {
  if (sequence >= held.newestFrom) return true;
  const first = held.messages[0]?.sequence;
  return held.gap !== undefined && first !== undefined && sequence >= first && sequence <= held.gap.after;
}

/** Adds a page to the held messages; what was set aside for these places comes first, so a removed message stays removed. */
function withPage<M extends Placed>(
  held: HeldMessages<M>,
  page: readonly M[],
): Pick<HeldMessages<M>, 'messages' | 'aside'> {
  const places = new Set(page.map((message) => message.sequence));
  const known = held.aside.filter((message) => places.has(message.sequence));
  return {
    messages: mergeMessages(mergeMessages(held.messages, known), page),
    aside: held.aside.filter((message) => !places.has(message.sequence)),
  };
}

/** Removed messages of places that are let go, kept so that a page that was asked for before can't bring them back. */
function letGo<M extends Placed>(held: HeldMessages<M>, stays: (message: M) => boolean): readonly M[] {
  const removed = held.messages.filter((message) => message.status === 'unavailable' && !stays(message));
  return removed.length === 0 ? held.aside : mergeMessages(held.aside, removed);
}

/**
 * The chat was read afresh. An answer that is older than what is held changes nothing. What is held stays when the new answer follows on from it; otherwise there would be a second
 * hole, and the chat starts over from the answer.
 */
export function holdNewest<M extends Placed>(
  held: HeldMessages<M>,
  snapshot: { readonly messages: readonly M[]; readonly history: Continuation },
): HeldMessages<M> {
  const older = cursorOf(snapshot.history);
  const first = snapshot.messages[0]?.sequence;
  const last = held.messages.at(-1)?.sequence;
  const from = first === undefined || older === undefined ? 1 : first;
  const end = snapshot.messages.at(-1)?.sequence;
  if (held.messages.length > 0 && (end === undefined || end < held.newestFrom - 1)) return held;
  if (last === undefined || last < from - 1)
    return { messages: snapshot.messages, newestFrom: from, older, gap: undefined, aside: [] };
  const added = withPage(held, snapshot.messages);
  return from < held.newestFrom && held.gap === undefined
    ? { ...held, ...added, newestFrom: from, older }
    : { ...held, ...added };
}

/** Messages that are new or have changed. One of a place that isn't held is not shown on its own: it is set aside. */
export function holdChanges<M extends Placed>(held: HeldMessages<M>, changed: readonly M[]): HeldMessages<M> {
  const known = changed.filter((message) => holds(held, message.sequence));
  const rest = changed.filter((message) => !holds(held, message.sequence));
  return {
    ...held,
    messages: mergeMessages(held.messages, known),
    aside: rest.length === 0 ? held.aside : mergeMessages(held.aside, rest),
  };
}

/** The page before the oldest held message. */
export function holdOlder<M extends Placed>(held: HeldMessages<M>, page: HistoryPage<M>): HeldMessages<M> {
  const older = cursorOf(page.continuation);
  const added = withPage(held, page.messages);
  const first = older === undefined ? 1 : (added.messages[0]?.sequence ?? held.newestFrom);
  return { ...held, ...added, older, newestFrom: held.gap === undefined ? first : held.newestFrom };
}

/** A page around a message far back. It takes the place of an earlier one, so there is never more than one hole. */
export function holdFarBack<M extends Placed>(held: HeldMessages<M>, page: HistoryPage<M>): HeldMessages<M> {
  const last = page.messages.at(-1)?.sequence;
  if (last === undefined) return held;
  const stays = (message: M) => message.sequence >= held.newestFrom;
  const newest: HeldMessages<M> = {
    ...held,
    messages: held.messages.filter(stays),
    gap: undefined,
    aside: letGo(held, stays),
  };
  const older = cursorOf(page.continuation);
  const added = withPage(newest, page.messages);
  if (last >= held.newestFrom - 1 || page.newer === undefined)
    return { ...newest, ...added, older, newestFrom: older === undefined ? 1 : added.messages[0]!.sequence };
  return { ...newest, ...added, older, gap: { after: last, before: held.newestFrom, cursor: page.newer } };
}

/** The next page into the hole, from its older side. */
export function holdBetween<M extends Placed>(held: HeldMessages<M>, page: HistoryPage<M>): HeldMessages<M> {
  if (held.gap === undefined) return held;
  const added = withPage(held, page.messages);
  const last = page.messages.at(-1)?.sequence;
  if (last === undefined || page.newer === undefined || last >= held.gap.before - 1) {
    const first = held.older === undefined ? 1 : (added.messages[0]?.sequence ?? held.newestFrom);
    return { ...held, ...added, newestFrom: first, gap: undefined };
  }
  return { ...held, ...added, gap: { ...held.gap, after: last, cursor: page.newer } };
}
