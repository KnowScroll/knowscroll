import { cuts, line, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { circle, pierced } from './metal.js';

/** A cast weight with a ring to hang it by. */
export const drawWeight: DrawPiece = (pen, { width, height, thread, seed }) => {
  const [half, top, foot] = [width / 2 - RIM, -height / 2 + RIM, height / 2 - RIM];
  const ring = Math.min(half * 0.36, height * 0.14);
  const shoulder = top + ring * 2.3;
  pierced(pen, circle(0, top + ring, ring), [circle(0, top + ring, ring * 0.52)], thread);
  edged(
    pen,
    [
      [-half * 0.2, top + ring * 1.8],
      [half * 0.2, top + ring * 1.8],
      [half * 0.3, shoulder + 1],
      [-half * 0.3, shoulder + 1],
    ],
    thread,
    seed,
  );
  const plinth = (foot - shoulder) * 0.14;
  const body: readonly Spot[] = [
    [-half * 0.6, shoulder],
    [half * 0.6, shoulder],
    [half * 0.74, shoulder + (foot - shoulder) * 0.1],
    [half * 0.9, foot - plinth],
    [half, foot - plinth],
    [half, foot],
    [-half, foot],
    [-half, foot - plinth],
    [-half * 0.9, foot - plinth],
    [-half * 0.74, shoulder + (foot - shoulder) * 0.1],
  ];
  edged(pen, body, thread, seed + 1);
  const ink = cutColour(thread);
  if (width < 18) return;
  const tall = foot - shoulder;
  cuts(pen, ink, [
    [-half * 0.6, shoulder + tall * 0.16, tall * 0.62, Math.min(2.4, half * 0.08), Math.PI / 2 + 0.13],
    [-half * 0.42, shoulder + tall * 0.22, tall * 0.4, Math.min(1.2, half * 0.04), Math.PI / 2 + 0.1],
    [-half * 0.55, shoulder + 3.4, half * 1.1, 1.2],
  ]);
  line(
    pen,
    [
      [-half + 1, foot - plinth],
      [half - 1, foot - plinth],
    ],
    ink,
    1,
  );
  // The mark of the founder, struck in a circle.
  if (width > 40) {
    pen.beginPath();
    pen.arc(half * 0.08, shoulder + tall * 0.46, half * 0.24, 0, Math.PI * 2);
    pen.stroke(ink, 1.1);
    cuts(pen, ink, [[half * 0.08 - half * 0.13, shoulder + tall * 0.46, half * 0.26, 1.4]]);
  }
};
