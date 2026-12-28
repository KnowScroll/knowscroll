import { curve, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';

/** A point of the bent line through three guides, `share` of the way along it. */
export const onBend = (from: Spot, bend: Spot, to: Spot, share: number): Spot => [
  mix(mix(from[0], bend[0], share), mix(bend[0], to[0], share), share),
  mix(mix(from[1], bend[1], share), mix(bend[1], to[1], share), share),
];

export interface Taper {
  readonly from: Spot;
  readonly bend: Spot;
  readonly to: Spot;
  readonly start: number;
  readonly end: number;
}

/** A tail, a neck or a trunk: a curved shape that thins from one end to the other. */
export function taper(pen: Pen, { from, bend, to, start, end }: Taper, colour: string): void {
  const left: Spot[] = [];
  const right: Spot[] = [];
  for (let step = 0; step <= 8; step += 1) {
    const share = step / 8;
    const [x, y] = onBend(from, bend, to, share);
    const [aheadX, aheadY] = onBend(from, bend, to, Math.min(1, share + 0.06));
    const [backX, backY] = onBend(from, bend, to, Math.max(0, share - 0.06));
    const long = Math.hypot(aheadX - backX, aheadY - backY) || 1;
    const half = mix(start, end, share) / 2;
    const nx = (-(aheadY - backY) / long) * half;
    const ny = ((aheadX - backX) / long) * half;
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  }
  curve(pen, [...left, ...right.reverse()]);
  pen.fill(colour);
}
