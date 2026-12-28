/** Representation bound only. Content supplies actual immutable duration/top-level anchors. */
export const KEEP_MAX_REVISION = Number.MAX_SAFE_INTEGER;
export const KEEP_ROOT_MAX_REVISION = 2_147_483_647;
export type PlacePosition =
  | { readonly kind: 'reel'; readonly positionMs: number }
  | { readonly kind: 'scroll'; readonly blockId: string; readonly offsetWithinBlock: number };
export type PositionTarget =
  | { readonly kind: 'reel'; readonly durationMs: number }
  | {
      readonly kind: 'scroll';
      readonly topLevelBlockIds: readonly string[];
      readonly earlierPlaces?: Readonly<Record<string, string | null>>;
    };
export function nextKeepRevision(base: number): number | undefined {
  return Number.isSafeInteger(base) && base >= 0 && base < KEEP_MAX_REVISION ? base + 1 : undefined;
}
/**
 * The place as it stands in the content served now, or `undefined` when it is none of it. A place kept in a Scroll that was replaced since is
 * the paragraph that tells the same thing now; when none does, it is the start of the Scroll.
 */
export function positionForTarget(position: PlacePosition, target: PositionTarget): PlacePosition | undefined {
  if (position.kind === 'reel')
    return target.kind === 'reel'
      ? { kind: 'reel', positionMs: Math.min(position.positionMs, target.durationMs) }
      : undefined;
  if (target.kind !== 'scroll') return undefined;
  const { topLevelBlockIds: places, earlierPlaces } = target;
  // The map is asked first: two revisions may use one id for two different things.
  const place = earlierPlaces === undefined ? position.blockId : (earlierPlaces[position.blockId] ?? places[0]);
  if (place === undefined || !places.includes(place)) return undefined;
  return {
    kind: 'scroll',
    blockId: place,
    offsetWithinBlock: place === position.blockId ? position.offsetWithinBlock : 0,
  };
}
