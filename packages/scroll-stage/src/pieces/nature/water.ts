import { cuts, line, type Gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** The box, and where the surface stands in it: lower when it boils, for the drops that leap. */
interface Tank {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly foot: number;
  readonly level: number;
}

/** The surface from left to right: a slow swell, broken and quick when it boils, still when it is ice. */
function surface({ left, right, level }: Tank, look: PieceLook): Spot[] {
  const boiling = look.is('boiling');
  const moving = 1 - look.is('frozen');
  const steps = Math.max(4, Math.round((right - left) / 7));
  return Array.from({ length: steps + 1 }, (_, index): Spot => {
    const x = mix(left, right, index / steps);
    const swell = Math.sin(x / 13 + look.time * 1.4 + look.seed) * 1.3 * moving;
    const broken = Math.sin(x / 4.3 + look.time * 9) * Math.sin(x / 7 - look.time * 5) * 3.4 * boiling;
    const edged = (chance(index + look.seed) - 0.5) * 1.6 * (1 - moving);
    return [x, level + swell + broken + edged];
  });
}

function outlineOf(pen: Pen, tank: Tank, top: readonly Spot[]): void {
  pen.beginPath();
  top.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.lineTo(tank.right, tank.foot);
  pen.lineTo(tank.left, tank.foot);
  pen.closePath();
}

/** Short level cuts in the body of the water, more of them in a larger box. */
function ripplesInside(pen: Pen, tank: Tank, look: PieceLook): void {
  const width = tank.right - tank.left;
  const deep = tank.foot - tank.level;
  const count = Math.round(clamp((width * deep) / 800, 2, 40));
  const pale: Gouge[] = [];
  const dark: Gouge[] = [];
  for (let index = 0; index < count; index += 1) {
    const long = Math.min(width * 0.7, 9 + chance(index + 3) * 20);
    const sway = Math.sin(look.time * 0.9 + index) * 2.5;
    const x = tank.left + 2 + chance(index * 7 + look.seed) * Math.max(0, width - long - 4) + sway;
    const y = tank.level + 7 + ((index + chance(index)) / count) * Math.max(0, deep - 11);
    (index % 3 === 0 ? pale : dark).push([x, y, long, 0.9]);
  }
  cuts(pen, PAPER, pale);
  cuts(pen, look.thread ? INK : '#4C5E66', dark);
}

/** Bubbles that swell as they rise, and the drops that leap where they break. */
function bubbles(pen: Pen, tank: Tank, share: number, look: PieceLook): void {
  const width = tank.right - tank.left;
  const deep = tank.foot - tank.level;
  const count = Math.round(clamp((width * deep) / 650, 4, 28));
  for (let index = 0; index < count; index += 1) {
    const age = (((look.time * (0.5 + chance(index) * 0.4) + chance(index * 3 + look.seed)) % 1) + 1) % 1;
    const radius = (1.4 + chance(index + 8) * 1.6 + age * 2.2) * share;
    const x = tank.left + 6 + chance(index * 5 + 1) * (width - 12) + Math.sin(age * 9 + index) * 1.8;
    const y = tank.foot - 5 - age * (deep - 9);
    pen.beginPath();
    pen.arc(x, y, radius, 0, TAU);
    pen.stroke(INK, 2.2);
    pen.stroke(PAPER, 1.2);
  }
  const leaps = Math.max(2, Math.round(width / 34));
  for (let index = 0; index < leaps; index += 1) {
    const age = (((look.time * 1.3 + chance(index + 40)) % 1) + 1) % 1;
    const x = tank.left + ((index + 0.5) / leaps) * width;
    const high = Math.sin(age * Math.PI) * 7 * share;
    for (const [dx, lift] of [
      [-4, 0.6],
      [1, 1],
      [5, 0.45],
    ] as const) {
      pen.beginPath();
      pen.arc(x + dx * (0.5 + age), tank.level - 2 - high * lift, 1.5 * share, 0, TAU);
      inked(pen, 1.2);
      pen.fill(PAPER);
    }
  }
}

/** Ice grows down from the surface: a pale block with round corners, frost on top, bubbles caught in it, two cracks. */
function ice(pen: Pen, tank: Tank, share: number, look: PieceLook): void {
  const width = tank.right - tank.left;
  const under = tank.level + (tank.foot - tank.level) * share;
  const deep = under - tank.level;
  const round = Math.min(14, width * 0.12, deep * 0.3);
  pen.beginPath();
  pen.moveTo(tank.left, tank.level);
  pen.lineTo(tank.right - round, tank.level);
  pen.quadraticCurveTo(tank.right, tank.level, tank.right, tank.level + round);
  pen.lineTo(tank.right, under - round);
  pen.quadraticCurveTo(tank.right, under, tank.right - round, under);
  pen.lineTo(tank.left + round, under);
  pen.quadraticCurveTo(tank.left, under, tank.left, under - round);
  pen.closePath();
  inked(pen, 1.8);
  pen.fill(look.thread ? '#FFF0A0' : '#C9DAD8');
  if (deep < 8) return;
  // Two long cracks, pale with a shadow beside each.
  for (const [from, to, share2] of [
    [0.12, 0.5, 0.86],
    [0.9, 0.62, 0.6],
  ] as const) {
    const spots: readonly Spot[] = [
      [tank.left + width * from, tank.level + 5],
      [tank.left + width * (from * 0.55 + to * 0.45), tank.level + deep * share2 * 0.36],
      [tank.left + width * (from * 0.4 + to * 0.6), tank.level + deep * share2 * 0.56],
      [tank.left + width * to, tank.level + deep * share2],
    ];
    line(
      pen,
      spots.map(([x, y]): Spot => [x + 1.8, y]),
      WARM[1],
      1.2,
    );
    line(pen, spots, PAPER, 2.4);
  }
  for (let index = 0; index < Math.round(clamp(width / 26, 3, 9)); index += 1) {
    const x = tank.left + 8 + chance(index + 60) * Math.max(0, width - 16);
    const y = tank.level + 10 + chance(index + 90) * Math.max(0, deep - 16);
    pen.beginPath();
    pen.arc(x, y, 1.4 + chance(index + look.seed) * 2.4, 0, TAU);
    pen.fill(PAPER);
    pen.stroke(WARM[1], 0.8);
  }
  // Frost lies thick and lumpy along the top.
  pen.beginPath();
  pen.moveTo(tank.left, tank.level);
  const lumps = Math.max(4, Math.round(width / 12));
  for (let index = 0; index < lumps; index += 1) {
    const x = tank.left + (index * width) / lumps;
    const fall = 5 + chance(index + look.seed) * 6;
    pen.quadraticCurveTo(
      x + width / lumps / 2,
      tank.level + Math.min(fall, deep * 0.3) * 2,
      x + width / lumps,
      tank.level,
    );
  }
  pen.closePath();
  pen.fill(PAPER);
}

/** Water up to a level: its box is the water. It boils with bubbles, and freezes from the top down. */
export const drawWater: DrawPiece = (pen, look) => {
  const { width, height } = look;
  const boiling = look.is('boiling');
  const frozen = look.is('frozen');
  const tank: Tank = {
    left: -width / 2,
    top: -height / 2,
    right: width / 2,
    foot: height / 2,
    level: -height / 2 + Math.min(height * 0.2, 2 + boiling * 9),
  };
  const top = surface(tank, look);
  // Frozen right through, the ice is the whole body, with its own round edge.
  if (frozen < 0.99) {
    outlineOf(pen, tank, top);
    inked(pen, 1.6);
    pen.save();
    outlineOf(pen, tank, top);
    pen.fade(0.86);
    pen.fill(look.thread ? YELLOW : WATER);
    pen.restore();
    ripplesInside(pen, tank, look);
  }
  if (frozen > 0.01) ice(pen, tank, frozen, look);
  if (boiling > 0.01) bubbles(pen, tank, boiling, look);
  // The surface itself, with the light just under it.
  if (frozen >= 0.99) return;
  line(pen, top, INK, 2.2);
  line(
    pen,
    top.map(([x, y]): Spot => [x, y + 2.6]),
    PAPER,
    1.1,
    [14, 6, 5, 7],
  );
};
