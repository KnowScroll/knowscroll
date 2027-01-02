import { box, cuts, dot, line, shape } from '../pen/marks.js';
import { mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import type { DrawThing } from './look.js';

/** How high the hand rail runs, and how far the blow that bent it reaches to each side of x = 8. */
const RAIL = -27;
const STRUCK = 8;
const REACH = 34;

/** How far a point of the iron at `x` is pushed over, from 0 to 1, by the blow. */
const blow = (x: number): number => {
  const share = Math.max(0, 1 - Math.abs(x - STRUCK) / REACH);
  return share * share * (3 - 2 * share);
};

/** A square post with a ball on top, which holds. */
function post(pen: Pen, x: number, { ink, cut }: Tones): void {
  box(pen, x - 2.6, -30, 5.2, 30.6, ink, 0.2);
  box(pen, x - 3.6, -2.4, 7.2, 3, ink, 0.1);
  dot(pen, x, -32.4, 3, ink);
  cuts(pen, cut, [
    [x - 0.8, -26, 22, 0.55, Math.PI / 2],
    [x - 2, -33.6, 2.6, 0.55, -0.5],
  ]);
}

/** One upright bar with its spear point: straight, or bowed out and dragged down. The one that was hit has snapped. */
function bar(pen: Pen, x: number, bent: number, { ink, cut }: Tones): void {
  const push = blow(x) * bent;
  const top = mix(-32, -13, push * push);
  const lean = push * 19;
  const snapped = Math.abs(x - STRUCK) < 4 && bent > 0.5;
  pen.beginPath();
  pen.moveTo(x, -1);
  pen.quadraticCurveTo(x + lean * 0.2, -15, x + lean * (snapped ? 0.4 : 1), snapped ? -13 : top);
  pen.stroke(ink, 2.1);
  if (snapped) {
    // The broken end, hanging from the rail.
    line(
      pen,
      [
        [x + lean, mix(RAIL, -18, push)],
        [x + lean * 1.25, -11],
      ],
      ink,
      2.1,
    );
    return;
  }
  const tip = x + lean;
  shape(
    pen,
    [
      [tip - 2, top + 0.6],
      [tip + lean * 0.1, top - 4.4],
      [tip + 2, top + 0.6],
    ],
    ink,
    0,
  );
  cuts(pen, cut, [[x - 0.2, -4, 6, 0.4, -Math.PI / 2]]);
}

/** The two flat rails; where the blow fell they sag and kink. */
function rails(pen: Pen, bent: number, { ink, cut }: Tones): void {
  for (const [y, sag, width] of [
    [RAIL, 15, 3.2],
    [-6, 3, 2.4],
  ] as const) {
    pen.beginPath();
    pen.moveTo(-72, y);
    for (let x = -68; x <= 72; x += 4) {
      const push = blow(x) * bent;
      pen.lineTo(x + push * 14 * (sag / 15), y + push * sag);
    }
    pen.stroke(ink, width);
  }
  cuts(pen, cut, [
    [-66, RAIL - 0.6, 30, 0.45],
    [42, RAIL - 0.6, 24, 0.45],
  ]);
}

/** An iron railing, whole or bent by something that went through it. */
export const railing: DrawThing = (pen, look) => {
  const bent = look.is('bent');
  const { tones } = look;
  for (let x = -63; x <= 63; x += 9) bar(pen, x, bent, tones);
  rails(pen, bent, tones);
  for (const x of [-72, 72]) post(pen, x, tones);
};
