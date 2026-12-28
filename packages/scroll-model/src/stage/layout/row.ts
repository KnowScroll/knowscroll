import { USABLE_WIDTH } from './measure.js';

/** Something that wants a place in a row: its size at scale 1, and the least height at which it can still be seen. */
export interface RowItem {
  readonly width: number;
  readonly height: number;
  readonly least: number;
}
export interface RowRoom {
  readonly width: number;
  readonly height: number;
  readonly gap: number;
  /** Small things may grow to this many times their size, and no more. */
  readonly most: number;
}

/**
 * One scale for a row, so that a house stays larger than a dog. A thing that would become too small to see is drawn larger than true,
 * and the others make room for it. The answer is the largest scale at which the whole row fits; nothing in it ever overlaps.
 */
export function fitRow(items: readonly RowItem[], room: RowRoom): readonly number[] {
  const at = (scale: number): readonly number[] =>
    items.map((item) => {
      const seen = Math.max(scale, item.least / item.height);
      return Math.min(seen, room.height / item.height, room.width / item.width);
    });
  const width = (scales: readonly number[]): number =>
    scales.reduce((total, scale, index) => total + scale * (items[index]?.width ?? 0), room.gap * (items.length - 1));
  let small = 0;
  let large = room.most;
  if (width(at(large)) <= room.width) return at(large);
  for (let round = 0; round < 24; round += 1) {
    const middle = (small + large) / 2;
    if (width(at(middle)) <= room.width) small = middle;
    else large = middle;
  }
  const scales = at(small);
  const total = width(scales);
  // Even the least sizes are too wide together: everything shrinks alike rather than overlap.
  const gaps = room.gap * (items.length - 1);
  return total <= room.width + 0.01 ? scales : scales.map((scale) => (scale * (room.width - gaps)) / (total - gaps));
}

/** The middle of each item, for a row that is centred on `centre`. */
export function spread(widths: readonly number[], centre: number, room = USABLE_WIDTH, gap = 14): readonly number[] {
  const things = widths.reduce((total, width) => total + width, 0);
  // Loose rows look lost: the air between things never gets wider than a third of the row.
  const air = widths.length > 1 ? Math.min((room - things) / (widths.length - 1), Math.max(gap, room / 7)) : 0;
  let left = centre - (things + air * (widths.length - 1)) / 2;
  return widths.map((width) => {
    const middle = left + width / 2;
    left += width + air;
    return middle;
  });
}
