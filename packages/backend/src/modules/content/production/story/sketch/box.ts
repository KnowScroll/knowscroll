/** A point on the sheet, and an outline or a line through many. */
export type Spot = readonly [x: number, y: number];
export type Path = readonly Spot[];

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The smallest box that holds all these spots. There may be more of them than a function takes as arguments, so they are gone through one by one. */
export function boxAround(spots: readonly Spot[]): Box {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of spots) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}
