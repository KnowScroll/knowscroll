import { curve, cuts, dot, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, FLESH, INK, PAPER, RUST, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { body, inked } from '../nature/edge.js';
import { along } from './along.js';
import { redCell } from './red-cell.js';

/** How far a narrowing has come in from the wall at x, as a part of the free half width. */
function swelling(x: number, long: number, share: number): number {
  const away = x / Math.min(long * 0.3, 60);
  return share * Math.max(0, 1 - away * away) ** 2;
}

interface Vessel {
  readonly long: number;
  readonly half: number;
  readonly wall: number;
}

/** One wall, above for side -1 and below for side 1: a soft band of living stuff, with what has settled on it. */
function wall(pen: Pen, side: -1 | 1, { long, half, wall }: Vessel, look: PieceLook): void {
  const { thread, time, seed } = look;
  const narrow = clamp(look.is('narrow') + look.is('blocked') * 0.5);
  const breathing = (x: number): number => Math.sin(x / 34 - time * 2 + seed) * 0.9;
  // What narrows the way: a pale lumpy layer that grows on the lining.
  if (narrow > 0.02) {
    // Only as far as it swells: beyond that there is nothing on the wall.
    const reach = Math.min(long * 0.3, 60);
    const spots = Array.from({ length: 13 }, (_, index) => (index / 6 - 1) * reach);
    pen.beginPath();
    spots.forEach((x, index) => {
      const rise = swelling(x, long, narrow) * (half - wall) * 0.72;
      const lump = rise > 1 ? (chance(index + side * 9) - 0.4) * 3 : 0;
      const y = side * (half - wall + breathing(x) - rise - lump);
      if (index === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    });
    for (const x of [reach, 0, -reach]) pen.lineTo(x, side * (half - wall / 2 + breathing(x)));
    pen.closePath();
    pen.stroke(INK, 3.2);
    pen.fill(PAPER);
    // Grains of fat in it, so that it is stuff on the wall and not a gap with two lines.
    for (const [index, x] of spots.entries()) {
      const rise = swelling(x, long, narrow) * (half - wall) * 0.72;
      if (rise < 4) continue;
      for (const depth of [0.25, 0.65]) {
        const at = x + (chance(index * 7 + depth * 10) - 0.5) * 7;
        dot(pen, at, side * (half - wall + breathing(x) - rise * depth), 1.5, WARM[1]);
      }
    }
  }
  // One smooth soft wall that swells and sags along its length, with no joints in it.
  const reaches = Math.max(1, Math.round(long / 90));
  const step = long / reaches;
  const at = (x: number, from: number): number => side * (from + breathing(x));
  /** A wavy edge at `depth` from the middle, traced on from where the pen is. */
  const edge = (depth: number, way: 1 | -1): void => {
    for (let index = 0; index < reaches; index += 1) {
      const from = way === 1 ? -long / 2 + index * step : long / 2 - index * step;
      const [middle, to] = [from + (way * step) / 2, from + way * step];
      const bulge = (index % 2 === 0 ? 2.4 : -1.2) * way;
      pen.quadraticCurveTo(middle, at(middle, depth + bulge), to, at(to, depth));
    }
  };
  pen.beginPath();
  pen.moveTo(-long / 2, at(-long / 2, half - 1));
  edge(half - 1, 1);
  pen.quadraticCurveTo(long / 2 + 3, at(long / 2, half - wall / 2), long / 2, at(long / 2, half - wall));
  edge(half - wall, -1);
  pen.quadraticCurveTo(-long / 2 - 3, at(-long / 2, half - wall / 2), -long / 2, at(-long / 2, half - 1));
  pen.closePath();
  inked(pen, 2.4);
  pen.fill(thread ? YELLOW : FLESH);
  // The inner lining: a pale skin with a fine dark line behind it, and the grain of the muscle outside.
  for (const [depth, colour, width] of [
    [half - wall + 2, thread ? CREAM : PAPER, 2.4],
    [half - wall + 4.4, RUST, 1.3],
  ] as const) {
    pen.beginPath();
    pen.moveTo(-long / 2 + 2, at(-long / 2, depth));
    edge(depth, 1);
    pen.stroke(colour, width);
  }
  const fibres = Math.round(long / 22);
  cuts(
    pen,
    INK,
    Array.from({ length: fibres }, (_, index) => {
      const x = -long / 2 + 6 + (index / fibres) * (long - 24) + chance(index + side * 7) * 8;
      const depth = mix(half - wall * 0.5, half - 3, chance(index * 3 + side));
      return [x, at(x, depth), 9 + chance(index + 5) * 6, 0.7, 0] as const;
    }),
  );
}

/** The clot that stops the way: cells caught in a tangle of threads. */
function clot(pen: Pen, share: number, { long, half, wall }: Vessel, { seed }: PieceLook): void {
  const free = half - wall;
  const wide = Math.min(long * 0.16, 30);
  body(
    pen,
    Array.from({ length: 12 }, (_, index): Spot => {
      const turn = (index / 12) * Math.PI * 2;
      const reach = 0.86 + chance(index + seed) * 0.26;
      return [Math.cos(turn) * wide * reach * share, Math.sin(turn) * free * reach * share * 1.04];
    }),
    WARM[3],
    2.4,
  );
  const size = clamp(free * 0.34, 3.4, 10);
  for (let index = 0; index < 7; index += 1) {
    pen.save();
    pen.translate(
      (chance(index * 3 + seed) - 0.5) * wide * 1.3 * share,
      (chance(index * 5 + 1) - 0.5) * free * 1.3 * share,
    );
    pen.rotate(chance(index + 40) * 3);
    redCell(pen, size * share, size * 0.6 * share, false, false);
    pen.restore();
  }
  for (let thread = 0; thread < 5; thread += 1) {
    curve(
      pen,
      [
        [-wide * share, mix(-free, free, chance(thread + 3)) * 0.7 * share],
        [0, (chance(thread + 9) - 0.5) * free * share],
        [wide * share, mix(-free, free, chance(thread + 15)) * 0.7 * share],
      ],
      false,
    );
    pen.stroke(PAPER, 0.9);
  }
}

function vessel(pen: Pen, long: number, thick: number, look: PieceLook): void {
  const size: Vessel = { long: long - 4, half: thick / 2 - 3, wall: clamp(thick * 0.21, 6, 20) };
  const blocked = look.is('blocked');
  // What flows in it is only hinted: a thin wash between the walls.
  pen.save();
  pen.fade(0.22);
  pen.beginPath();
  pen.rect(-size.long / 2, -(size.half - size.wall / 2), size.long, (size.half - size.wall / 2) * 2);
  pen.fill(look.thread ? YELLOW : RUST);
  pen.restore();
  wall(pen, -1, size, look);
  wall(pen, 1, size, look);
  if (blocked > 0.02) clot(pen, blocked, size, look);
}

/** A vessel cut open: two soft walls along the longer side, free between them, narrowed, or stopped by a clot. */
export const drawTunnel: DrawPiece = (pen, look) => along(pen, look, (long, thick) => vessel(pen, long, thick, look));
