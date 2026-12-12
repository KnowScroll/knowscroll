import type { RoomReelState } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { ReelRequestState } from '../domain/reels.js';
import type { ContentCard, ContentRef, MessageRow, RoomLock, RoomPorts } from './ports.js';
import type { ReelRequestView } from './reel-ports.js';

const keyOf = (ref: ContentRef) => `${ref.assetId}:${String(ref.assetRevision)}`;

/** The state a card shows for the request that stands for it, in the words of the contract. */
export function reelStateOfRequest(request: {
  readonly state: ReelRequestState;
  readonly reel: ContentRef | null;
  readonly ahead: number;
}): RoomReelState {
  switch (request.state) {
    case 'queued':
      return { state: 'queued', ahead: Math.min(request.ahead, 1_000) };
    case 'making':
      return { state: 'making' };
    case 'ready':
      return request.reel === null
        ? { state: 'failed' }
        : { state: 'ready', reel: { assetId: request.reel.assetId, assetRevision: request.reel.assetRevision } };
    case 'failed':
    case 'refused':
      return { state: 'failed' };
  }
}

/** Whether the card of a message is a library Scroll. */
function isScrollCard(card: ContentCard | undefined): boolean {
  if (card === undefined) return false;
  if (card.status === 'available') return card.metadata.kind === 'scroll';
  return card.status === 'corrected' && card.current.metadata.kind === 'scroll';
}

/**
 * What each Scroll card of a page says about making a Reel of it (v6 5.7): how its request stands when one was made for it (anyone in the room
 * sees the newest one), else whether a member may ask (the library has a recipe and a twin a Reel can be made from), and when this world has no
 * Reel maker and the library has no Reel of that Scroll, that Reels cannot be made here. A card with no such answer has no entry: a
 * card that is not a Scroll, a Scroll with no recipe, a made-to-order Scroll, a card the queue posted. One read of the library for each
 * distinct Scroll of the page, in the caller's transaction; nothing is written.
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
      !row.hidden && row.content !== null && row.reelCard === null && isScrollCard(cards.get(keyOf(row.content))),
  );
  if (scrolls.length === 0) return out;
  const requests: ReadonlyMap<string, ReelRequestView> = await p.reels.viewOf(
    lock,
    scrolls.map((row) => row.messageId),
  );
  const read = new Map<string, Awaited<ReturnType<RoomPorts['readReelForScroll']>>>();
  for (const row of scrolls) {
    const request = requests.get(row.messageId);
    if (request !== undefined) {
      out.set(row.messageId, reelStateOfRequest(request));
      continue;
    }
    const scroll = row.content!;
    const key = keyOf(scroll);
    let found = read.get(key);
    if (found === undefined) {
      found = await p.readReelForScroll(scope, scroll.assetId, scroll.assetRevision);
      read.set(key, found);
    }
    if (found.recipeKey === null) continue;
    out.set(
      row.messageId,
      found.releasedReel !== null || p.reelSettings.enabled ? { state: 'can_ask' } : { state: 'unavailable_here' },
    );
  }
  return out;
}
