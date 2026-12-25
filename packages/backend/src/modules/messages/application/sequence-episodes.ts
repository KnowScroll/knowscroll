import type { ThreadEpisode } from '@knowscroll/contracts';
import type { ContentSequence, SequenceUnit, ShareableContent } from '../../content/public.js';
import { contentKey } from '../domain/content-key.js';

/** The reads behind a root's episodes. A module binds them to its own ports, lock and reader. */
export interface EpisodeReads {
  readonly sequence: () => Promise<ContentSequence | undefined>;
  readonly cards: (units: readonly SequenceUnit[]) => Promise<readonly ShareableContent[]>;
  /** Which of these assets the caller themselves activated. */
  readonly visited: (assetIds: readonly string[]) => Promise<ReadonlySet<string>>;
}

export interface Episodes {
  sequence: { kind: 'single' } | { kind: 'series'; total: number };
  episodes: ThreadEpisode[];
}

function episodeOf(
  unit: SequenceUnit,
  card: ShareableContent | undefined,
  visited: ReadonlySet<string>,
  inSeries: boolean,
): ThreadEpisode {
  const metadata =
    card?.status === 'available' ? card.metadata : card?.status === 'corrected' ? card.current.metadata : undefined;
  return {
    assetId: unit.assetId,
    assetRevision: unit.assetRevision,
    kind: unit.kind,
    ...(inSeries && unit.part !== undefined ? { part: unit.part } : {}),
    title: metadata?.title ?? 'No longer available',
    state: card?.status === 'available' ? 'ready' : card?.status === 'corrected' ? 'corrected' : 'unavailable',
    visited: visited.has(unit.assetId),
  };
}

/**
 * The episodes of a root: the declared series it belongs to, by part, or the root alone; `undefined` when the root's
 * revision does not exist. `visited` is the caller's own history only (they activated that content); it says nothing of
 * what another member has seen and is never a grade. A unit that is corrected or withdrawn says so; nothing is
 * substituted for it.
 */
export async function sequenceEpisodes(reads: EpisodeReads): Promise<Episodes | undefined> {
  const sequence = await reads.sequence();
  if (sequence === undefined) return undefined;
  const units = sequence.kind === 'single' ? [sequence.unit] : sequence.units;
  const cards = await reads.cards(units);
  const byKey = new Map(cards.map((card) => [contentKey(card.target), card]));
  const visited = await reads.visited([...new Set(units.map((unit) => unit.assetId))]);
  const inSeries = sequence.kind === 'series';
  return {
    sequence: inSeries ? { kind: 'series', total: units.length } : { kind: 'single' },
    episodes: units.map((unit) => episodeOf(unit, byKey.get(contentKey(unit)), visited, inSeries)),
  };
}
