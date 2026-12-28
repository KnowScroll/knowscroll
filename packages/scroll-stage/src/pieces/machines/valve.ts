import { line, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged } from '../rim.js';
import { hatch, pin } from './metal.js';

/** A plate with a sloping hole, and a disc with the same slope that sits in it on a stem; open, the disc is lifted clear. */
export const drawValve: DrawPiece = (pen, { width, height, thread, seed, is }) => {
  const [half, high] = [width / 2 - 2, height / 2 - 1];
  const plate = Math.max(9, Math.min(height * 0.22, 24));
  const disc = plate * 1.05;
  const mouth = Math.max(10, Math.min(half * 0.62, height * 0.62, 70));
  const slope = plate * 0.6;
  // The seat lies low enough for the disc to rise above it inside the box.
  const top = Math.min(high - plate - 2, height * 0.14);
  for (const way of [-1, 1]) {
    const seat: readonly Spot[] = [
      [way * half, top],
      [way * mouth, top],
      [way * (mouth - slope), top + plate],
      [way * half, top + plate],
    ];
    edged(pen, seat, thread, seed);
    hatch(pen, way < 0 ? -half : mouth, top, half - mouth, plate, thread);
  }
  const lift = is('open') * Math.max(4, Math.min(height * 0.34, top + high - 4));
  const y = top - lift;
  const stem = Math.max(2.4, Math.min(5, width * 0.035));
  // The stem runs up through a guide that holds it straight.
  edged(
    pen,
    [
      [-stem / 2, -high + 2],
      [stem / 2, -high + 2],
      [stem / 2, y + 2],
      [-stem / 2, y + 2],
    ],
    thread,
    seed + 1,
  );
  pin(pen, 0, -high + 3 + stem, stem * 1.1, thread);
  const face: readonly Spot[] = [
    [-mouth - 1, y - disc * 0.35],
    [mouth + 1, y - disc * 0.35],
    [mouth, y],
    [mouth - slope, y + disc * 0.85],
    [-mouth + slope, y + disc * 0.85],
    [-mouth, y],
  ];
  edged(pen, face, thread, seed + 2);
  line(
    pen,
    [
      [-mouth + 3, y + 1],
      [mouth - 3, y + 1],
    ],
    cutColour(thread),
    1.2,
  );
};
