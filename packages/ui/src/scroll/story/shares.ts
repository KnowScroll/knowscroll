import type { Scroll } from '@knowscroll/scroll-model';

/** The two ends of a paragraph that tells of two shares: 17 of 100 people in 1801, 54 in 1891. */
export interface SharePair {
  readonly from: ShareEnd;
  readonly to: ShareEnd;
}
interface ShareEnd {
  readonly label: string;
  /** What a screen reader says at this end. */
  readonly words: string;
}

const endOf = ({ part, when }: { readonly part: number; readonly when?: string | undefined }): ShareEnd =>
  when === undefined ? { label: `${part}%`, words: `${part}%` } : { label: when, words: `${when}, ${part}%` };

/** Which paragraphs have two shares, by their place in the Scroll. */
export function sharesOf({
  paragraphs,
  staging,
}: Pick<Scroll, 'paragraphs' | 'staging'>): ReadonlyMap<number, SharePair> {
  const pairs = new Map<number, SharePair>();
  for (const stage of staging.stages) {
    if (stage.kind !== 'scene') continue;
    for (const beat of stage.beats)
      if (beat.shot === 'share' && beat.then !== undefined)
        pairs.set(
          paragraphs.findIndex((paragraph) => paragraph.id === beat.p),
          { from: endOf(beat), to: endOf(beat.then) },
        );
  }
  return pairs;
}
