import { chance } from '../../pen/numbers.js';
import type { Pane } from '../building/lamps.js';

export interface House {
  readonly left: number;
  readonly width: number;
  readonly height: number;
  /** How high its roof rises above the walls; a gable turns its end to the street. */
  readonly roof: number;
  readonly gable: boolean;
  readonly seed: number;
}

/** A run of houses wall to wall from `from` to `to`, none quite like its neighbour. */
export function terrace(
  { from, to }: { readonly from: number; readonly to: number },
  { widths, heights, roofs }: { widths: readonly [number, number]; heights: readonly [number, number]; roofs: number },
  seed: number,
): readonly House[] {
  const houses: House[] = [];
  let left = from;
  for (let index = 0; left < to - 8; index += 1) {
    const at = seed + index * 5;
    const width = Math.min(widths[0] + chance(at) * (widths[1] - widths[0]), to - left);
    houses.push({
      left,
      width,
      height: heights[0] + chance(at + 1) * (heights[1] - heights[0]),
      roof: roofs * (0.7 + chance(at + 2) * 0.5),
      gable: chance(at + 3) > 0.6,
      seed: at,
    });
    left += width - 1;
  }
  return houses;
}

/** The windows of one house: as many as it has room for, one here and there bricked up. */
export function panesOf({ left, width, height, seed }: House, pane: { width: number; height: number }): Pane[] {
  const across = Math.max(1, Math.floor((width - 4) / (pane.width + 5)));
  const floors = Math.max(1, Math.floor((height - 5) / (pane.height + 6)));
  const gap = (width - across * pane.width) / (across + 1);
  return Array.from({ length: across * floors }, (_, index) => ({
    x: left + gap + (index % across) * (pane.width + gap),
    y: -height + 5 + Math.floor(index / across) * (pane.height + 6),
    width: pane.width,
    height: pane.height,
  })).filter((_, index) => chance(seed + index + 11) > 0.18);
}
