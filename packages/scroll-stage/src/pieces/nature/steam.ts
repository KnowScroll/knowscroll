import { curve, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, WARM, YELLOW, YELLOW_LIGHT } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

interface Wisp {
  readonly home: number;
  readonly foot: number;
  readonly head: number;
  /** How far it swings to either side, and how thick it is at its fullest. */
  readonly swing: number;
  readonly thick: number;
  readonly phase: number;
}

/** The middle line of a wisp: `up` 0 at its foot, 1 at its head. The wave travels upwards. */
function along({ home, foot, head, swing, phase }: Wisp, up: number): Spot {
  return [home + Math.sin(up * TAU * 1.1 - phase) * swing * (0.35 + up * 0.65), mix(foot, head, up)];
}

/** The last of a wisp rolls over into a scroll. */
function scrollEnd(wisp: Wisp): Spot[] {
  const [x, y] = along(wisp, 1);
  const [before] = along(wisp, 0.92);
  const side = x >= before ? 1 : -1;
  const radius = wisp.swing * 0.55 + wisp.thick * 0.4;
  return Array.from({ length: 10 }, (_, index): Spot => {
    const turn = Math.PI + ((index + 1) / 10) * 4.7;
    const reach = radius * (1 - index / 16);
    return [x + side * (radius + Math.cos(turn) * reach), y + Math.sin(turn) * reach];
  });
}

/** One cut ribbon along a line: the pale edge, the black, and the steam inside it. */
function ribbon(pen: Pen, spots: readonly Spot[], thick: number, colour: string): void {
  curve(pen, spots, false);
  inked(pen, thick + 1.6);
  pen.stroke(colour, Math.max(1, thick - 1.4));
}

/** A wisp and the shorter one that rises beside it. */
function plume(pen: Pen, wisp: Wisp, colour: string): void {
  const beside = { ...wisp, home: wisp.home + wisp.thick * 1.9 + 3, phase: wisp.phase + 0.5 };
  ribbon(
    pen,
    [0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((up) => along(beside, up)),
    wisp.thick * 0.6,
    colour,
  );
  const main = Array.from({ length: 12 }, (_, index) => along(wisp, index / 11));
  ribbon(pen, [...main, ...scrollEnd(wisp)], wisp.thick, colour);
}

/** The wisps that fit side by side in the box, every other one a little later on its way. */
function wisps({ width, height, time, is, seed }: PieceLook): Wisp[] {
  const thin = is('thin');
  const count = Math.round(clamp(width / 48, 1, 6));
  const lane = width / count;
  const thick = clamp(Math.min(lane * 0.16, height * 0.07), 3.4, 7) * (1 - thin * 0.45);
  return Array.from({ length: count }, (_, index): Wisp => {
    const tall = height * (0.68 + chance(seed + index) * 0.2) * (1 - thin * 0.12);
    const room = height - tall - thick;
    const foot = height / 2 - 2 - (index % 2 === 0 ? 0 : room * 0.9);
    return {
      home: -width / 2 + lane * (index + 0.42),
      foot,
      head: foot - tall + thick,
      swing: clamp(Math.min(lane * 0.26, height * 0.1), 3, 15),
      thick,
      phase: time * 1.3 + chance(seed * 3 + index) * TAU,
    };
  });
}

/** The body of the steam: a pale cloud that fills the box, lumpy above, so that a full cylinder looks full. */
function cloud(pen: Pen, { width, height, time, is, seed, thread }: PieceLook): void {
  const lumps = Math.max(3, Math.round(width / 26));
  const deep = Math.min(12, height * 0.16);
  const top = -height / 2 + deep;
  pen.save();
  pen.fade(0.85 - is('thin') * 0.6);
  pen.beginPath();
  pen.moveTo(-width / 2, height / 2);
  pen.lineTo(-width / 2, top);
  for (let index = 0; index < lumps; index += 1) {
    const x = -width / 2 + (index * width) / lumps;
    const rise = deep * (1.2 + chance(seed + index) * 0.8 + Math.sin(time * 1.1 + index * 2) * 0.12);
    pen.quadraticCurveTo(x + width / lumps / 2, top - rise, x + width / lumps, top);
  }
  pen.lineTo(width / 2, height / 2);
  pen.closePath();
  pen.fill(thread ? YELLOW_LIGHT : PAPER);
  pen.stroke(WARM[1], 1.2);
  pen.restore();
}

/** Steam: a pale cloud with curled ribbons rising in it; thinned out, both are slight and faint. */
export const drawSteam: DrawPiece = (pen, look) => {
  cloud(pen, look);
  pen.save();
  pen.fade(1 - look.is('thin') * 0.3);
  for (const wisp of wisps(look)) plume(pen, wisp, look.thread ? YELLOW : PAPER);
  pen.restore();
};
