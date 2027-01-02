import type { PartArrival } from '@knowscroll/ui';

/** What the cover of a Scroll says under its line: how long it takes, and which Part it is. */
export function storyFoot(minutes: number, partLabel?: string): string {
  const time = `${String(Math.max(1, Math.round(minutes)))} min`;
  return partLabel === undefined ? time : `${time} · ${partLabel}`;
}

/** In the place of the Part, for a reader whose address led to something the Scroll no longer tells. */
export const PLACE_GONE = 'that part is gone, so start here';

/** The same place, for a reader who came here from the Part before. */
export const arrivalFoot = ({ part, from }: PartArrival): string => `${part} · your place in ${from} is kept`;
