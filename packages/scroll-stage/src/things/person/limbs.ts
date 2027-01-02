import { cuts, dot, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Wardrobe } from './wardrobe.js';

/** A piece of an arm or leg: wide at each end as given, and swelling or pinched in the middle like a calf or a wrist. */
export function segment(
  pen: Pen,
  from: Spot,
  to: Spot,
  [first, middle, last]: readonly [number, number, number],
  colour: string,
): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const nx = -(to[1] - from[1]) / length / 2;
  const ny = (to[0] - from[0]) / length / 2;
  // A quadratic reaches half way to its control point, so the control stands twice as far out.
  const bulge = 2 * middle - (first + last) / 2;
  const mx = from[0] + (to[0] - from[0]) * 0.42;
  const my = from[1] + (to[1] - from[1]) * 0.42;
  pen.beginPath();
  pen.moveTo(from[0] + nx * first, from[1] + ny * first);
  pen.quadraticCurveTo(mx + nx * bulge, my + ny * bulge, to[0] + nx * last, to[1] + ny * last);
  pen.lineTo(to[0] - nx * last, to[1] - ny * last);
  pen.quadraticCurveTo(mx - nx * bulge, my - ny * bulge, from[0] - nx * first, from[1] - ny * first);
  pen.closePath();
  pen.fill(colour);
  dot(pen, from[0], from[1], first / 2, colour);
  dot(pen, to[0], to[1], last / 2, colour);
}

/** A thin light along the back of a limb. It is what keeps one black leg or arm apart from what lies behind it. */
export function edgeLight(pen: Pen, from: Spot, to: Spot, width: number, colour: string): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const nx = -(to[1] - from[1]) / length;
  const ny = (to[0] - from[0]) / length;
  const x = from[0] + (to[0] - from[0]) * 0.14 + nx * width;
  const y = from[1] + (to[1] - from[1]) * 0.14 + ny * width;
  cuts(pen, colour, [[x, y, length * 0.72, 0.34, Math.atan2(to[1] - from[1], to[0] - from[0])]]);
}

/** A shoe, boot or sandal at the ankle, its toe forward, turned as the foot is. */
export function foot(pen: Pen, ankle: Spot, turn: number, kind: Wardrobe['feet'], tones: Tones): void {
  pen.save();
  pen.translate(ankle[0], ankle[1]);
  pen.rotate(turn);
  const high = kind === 'boot' ? -3.6 : -0.9;
  shape(
    pen,
    [
      [-1.5, high],
      [1.4, high],
      [1.5, -0.4],
      [4, 0.3],
      [4.3, 1.6],
      [-1.7, 1.6],
    ],
    tones.ink,
    0,
  );
  if (kind === 'boot') cuts(pen, tones.cut, [[-1.3, high + 0.6, 2.8, 0.34]]);
  if (kind === 'sandal')
    cuts(pen, tones.cut, [
      [-1, -0.6, 2.6, 0.3, 0.3],
      [0.8, -0.8, 2.2, 0.3, 1.1],
    ]);
  if (kind === 'trainer') cuts(pen, tones.paper, [[-1.7, 0.9, 6, 0.5]]);
  if (kind === 'shoe' || kind === 'buckled') cuts(pen, tones.cut, [[1.6, 0, 1.8, 0.26, 0.3]]);
  pen.restore();
}

/**
 * A mitten of a hand with a thumb, pointing on from the forearm; `point` stretches out the first finger and `spread` opens
 * the whole hand.
 */
export function hand(pen: Pen, at: Spot, reach: number, tones: Tones, point: number, spread: number): void {
  pen.save();
  pen.translate(at[0], at[1]);
  pen.rotate(-reach);
  pen.beginPath();
  pen.ellipse(0, 1, 1.25, 1.75, 0, 0, Math.PI * 2);
  pen.fill(tones.ink);
  pen.beginPath();
  pen.ellipse(0.95, 0.7, 0.55, 1.15, -0.55, 0, Math.PI * 2);
  pen.fill(tones.ink);
  if (spread > 0)
    for (const lean of [-1.5, -0.5, 0.5, 1.5])
      segment(pen, [lean * 0.4, 1.6], [lean * 1.25, 1.6 + 2.6 * spread], [0.95, 0.8, 0.6], tones.ink);
  if (point > 0) segment(pen, [-0.1, 1.4], [-0.2, 1.4 + 3.4 * point], [1.2, 0.95, 0.75], tones.ink);
  pen.restore();
}
