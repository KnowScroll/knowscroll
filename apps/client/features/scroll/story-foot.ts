import type { PartArrival } from '@knowscroll/ui';

/** What the cover of a Scroll says under its line: how long it takes, and which Part it is. */
export function storyFoot(minutes: number, partLabel?: string): string {
  const time = `${String(Math.max(1, Math.round(minutes)))} min`;
  return partLabel === undefined ? time : `${time} · ${partLabel}`;
}

/** The same place, for a reader who came here from the Part before. */
export const arrivalFoot = ({ part, from }: PartArrival): string => `${part} · your place in ${from} is kept`;
