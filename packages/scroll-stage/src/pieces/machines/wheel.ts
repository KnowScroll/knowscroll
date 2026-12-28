import { dot, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { DrawPiece } from '../look.js';
import { bodyColour, cutColour, RIM } from '../rim.js';
import { circle, pierced, pin, rimColour } from './metal.js';

/** A spoked wheel: a heavy rim, spokes that grow thicker towards the hub, and the hub on its pin. */
export const drawWheel: DrawPiece = (pen, { width, thread }) => {
  const radius = width / 2 - RIM;
  const rim = Math.max(2.4, Math.min(11, radius * 0.17));
  const spokes = radius < 24 ? 4 : radius < 60 ? 6 : 8;
  const hub = Math.max(2.4, radius * 0.19);
  for (let index = 0; index < spokes; index += 1) {
    const angle = (index / spokes) * TAU + 0.2;
    const at = (reach: number, side: number): Spot => [
      Math.cos(angle) * reach - Math.sin(angle) * side,
      Math.sin(angle) * reach + Math.cos(angle) * side,
    ];
    const thick = Math.max(1, radius * 0.075);
    pierced(
      pen,
      [
        at(hub * 0.6, -thick),
        at(radius - rim * 0.6, -thick * 0.55),
        at(radius - rim * 0.6, thick * 0.55),
        at(hub * 0.6, thick),
      ],
      [],
      thread,
    );
  }
  pierced(pen, circle(0, 0, radius), [circle(0, 0, radius - rim)], thread);
  if (rim > 5) ring(pen, 0, 0, radius - rim * 0.42, 1, cutColour(thread));
  dot(pen, 0, 0, hub + RIM, rimColour(thread));
  dot(pen, 0, 0, hub, bodyColour(thread));
  pin(pen, 0, 0, hub * 0.62, thread);
};

/** Three curved slots through the web of the pulley. */
function slots(radius: number): readonly (readonly Spot[])[] {
  return Array.from({ length: 3 }, (_, index) => {
    const from = (index / 3) * TAU + 0.35;
    const arc = (reach: number, way: 1 | -1): readonly Spot[] =>
      Array.from({ length: 9 }, (_, step): Spot => {
        const angle = from + (way === 1 ? step / 8 : 1 - step / 8) * (TAU / 3 - 0.7);
        return [Math.cos(angle) * reach, Math.sin(angle) * reach];
      });
    return [...arc(radius * 0.56, 1), ...arc(radius * 0.34, -1)];
  });
}

/** A pulley: a solid cast wheel, the groove for its rope between two cheeks, slots through its web and a stout axle. */
export const drawPulley: DrawPiece = (pen, { width, thread }) => {
  const radius = width / 2 - RIM;
  pierced(pen, circle(0, 0, radius), radius < 14 ? [] : slots(radius), thread);
  const ink = cutColour(thread);
  const lip = Math.min(radius * 0.4, Math.max(2.2, radius * 0.13));
  // The groove: two fine edges of the cheeks, and light lying in the channel between them.
  ring(pen, 0, 0, radius - lip * 0.55, 1.1, ink);
  ring(pen, 0, 0, radius - lip * 1.55, 1.1, ink);
  if (radius > 14) {
    pen.beginPath();
    pen.arc(0, 0, radius - lip * 1.05, -2.7, -1.2);
    pen.stroke(ink, Math.max(1.2, lip * 0.45));
  }
  pin(pen, 0, 0, Math.max(2.4, radius * 0.22), thread);
};
