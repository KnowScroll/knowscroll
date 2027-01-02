import type { RoomReelState } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import { contentKey } from '../../messages/public.js';
import { reelDayOf, type ReelRequestState } from '../domain/reels.js';
import type { ContentCard, ContentRef, MessageRow, RoomLock, RoomPorts } from './ports.js';
import type { ReelRequestView } from './reel-ports.js';

/**
 * The state a card shows for the request that stands for it, in the words of the contract. A request that ended (`failed`, `refused`) has no
 * state of its own: the card goes back to what a new ask would meet, which `readReelStates` works out.
 */
export function reelStateOfRequest(request: {
  readonly state: ReelRequestState;
  readonly reel: ContentRef | null;
  readonly ahead: number;
}): RoomReelState | undefined {
  switch (request.state) {
    case 'queued':
      return { state: 'queued', ahead: Math.min(request.ahead, 1_000) };
    case 'making':
      return { state: 'making' };
    case 'ready':
      return request.reel === null
        ? undefined
        : { state: 'ready', reel: { assetId: request.reel.assetId, assetRevision: request.reel.assetRevision } };
    case 'failed':
    case 'refused':
      return undefined;
  }
}

/** Whether the card of a message is a library Scroll. */
export function isScrollCard(card: ContentCard | undefined): boolean {
  if (card === undefined) return false;
  if (card.status === 'available') return card.metadata.kind === 'scroll';
  return card.status === 'corrected' && card.current.metadata.kind === 'scroll';
}

/**
 * What each Scroll card of a page says about making a Reel of it (v6 5.7): how its request stands while one is live or its Reel is made
 * (anyone in the room sees the newest one), else what a new ask would meet: `failed` when the recipe failed today after the engine ran (a
 * new ask is refused until tomorrow), `can_ask` when the library has a recipe and a twin a Reel can be made from (a request that failed
 * before the engine ran, or on an earlier day, leaves the button there again), and, when this world has no Reel maker and the library has no
 * Reel of that Scroll, that Reels cannot be made here. A card with no such answer has no entry: a card that is not a Scroll, a Scroll with no
 * recipe, a made-to-order Scroll, a card the queue posted. One read of the library for each distinct Scroll of the page, in the caller's
 * transaction; nothing is written. No card says anything of it to a person without Reels (D-522).
 */
export async function readReelStates(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  rows: readonly MessageRow[],
  cards: ReadonlyMap<string, ContentCard>,
): Promise<ReadonlyMap<string, RoomReelState>> {
  const out = new Map<string, RoomReelState>();
  const scrolls = rows.filter(
    (row) =>
      !row.hidden && row.content !== null && row.reelCard === null && isScrollCard(cards.get(contentKey(row.content))),
  );
  if (scrolls.length === 0 || !(await p.hasFeature(scope, 'reels'))) return out;
  const requests: ReadonlyMap<string, ReelRequestView> = await p.reels.viewOf(
    lock,
    scrolls.map((row) => row.messageId),
  );
  const read = new Map<string, Awaited<ReturnType<RoomPorts['readReelForScroll']>>>();
  const readOf = async (scroll: ContentRef) => {
    const key = contentKey(scroll);
    let found = read.get(key);
    if (found === undefined) {
      found = await p.readReelForScroll(scope, scroll.assetId, scroll.assetRevision);
      read.set(key, found);
    }
    return found;
  };
  // What a new ask would meet, for each card with no live or made request.
  const open: { readonly messageId: string; readonly recipeKey: string; readonly held: boolean }[] = [];
  for (const row of scrolls) {
    const request = requests.get(row.messageId);
    const ofRequest = request === undefined ? undefined : reelStateOfRequest(request);
    if (ofRequest !== undefined) {
      out.set(row.messageId, ofRequest);
      continue;
    }
    const found = await readOf(row.content!);
    if (found.recipeKey !== null)
      open.push({ messageId: row.messageId, recipeKey: found.recipeKey, held: found.releasedReel !== null });
  }
  // A Reel the library holds is posted for nothing whatever happened before; one it does not hold is refused for the rest of the day when
  // its last job was paid for and did not pass.
  const failedToday = await p.reels.failedAfterRun(
    lock,
    [...new Set(open.filter((card) => !card.held).map((card) => card.recipeKey))],
    reelDayOf(p.now()),
  );
  for (const card of open)
    out.set(
      card.messageId,
      !card.held && failedToday.has(card.recipeKey)
        ? { state: 'failed' }
        : card.held || p.reelSettings.enabled
          ? { state: 'can_ask' }
          : { state: 'unavailable_here' },
    );
  return out;
}
