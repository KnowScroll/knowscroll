import { cuts, gouge, line, type Gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WATER, YELLOW } from '../../pen/tones.js';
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

/** Ice grows down from the surface: a pale sheet with its facets and a crack. */
function ice(pen: Pen, tank: Tank, top: readonly Spot[], share: number, look: PieceLook): void {
  const width = tank.right - tank.left;
  const under = tank.level + (tank.foot - tank.level) * share;
  pen.save();
  outlineOf(pen, { ...tank, foot: under }, top);
  pen.fade(0.82);
  pen.fill(look.thread ? '#FFF0A0' : '#DCE3DE');
  pen.restore();
  line(
    pen,
    [
      [tank.left, under],
      [tank.right, under],
    ],
    INK,
    1.2,
  );
  const facets = Math.round(clamp(width / 45, 1, 6));
  for (let index = 0; index < facets; index += 1) {
    // A crack that forks, slanting one way or the other.
    const x = tank.left + ((index + 0.3 + chance(index + look.seed) * 0.4) / facets) * width;
    const lean = index % 2 === 0 ? 1 : -1;
    const reach = (under - tank.level) * (0.5 + chance(index + 20) * 0.4);
    const inside = (along: number): number => clamp(along, tank.left + 3, tank.right - 3);
    const knee: Spot = [inside(x + lean * reach * 0.22), tank.level + reach * 0.45];
    line(pen, [[x, tank.level + 2], knee, [inside(knee[0] - lean * reach * 0.1), tank.level + reach]], INK, 1);
    line(pen, [knee, [inside(knee[0] + lean * reach * 0.3), knee[1] + reach * 0.16]], INK, 0.8);
  }
  pen.beginPath();
  for (let index = 0; index < facets * 3; index += 1) {
    const x = tank.left + 3 + chance(index + 60) * Math.max(0, width - 16);
    const y = tank.level + 4 + chance(index + 90) * Math.max(0, under - tank.level - 8);
    gouge(pen, x, y, 9, 1.3, -0.6);
  }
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
  outlineOf(pen, tank, top);
  inked(pen, 1.6);
  pen.save();
  outlineOf(pen, tank, top);
  pen.fade(0.86);
  pen.fill(look.thread ? YELLOW : WATER);
  pen.restore();
  ripplesInside(pen, tank, look);
  if (frozen > 0.01) ice(pen, tank, top, frozen, look);
  if (boiling > 0.01) bubbles(pen, tank, boiling, look);
  // The surface itself, with the light just under it.
  line(pen, top, INK, 2.2);
  line(
    pen,
    top.map(([x, y]): Spot => [x, y + 2.6]),
    PAPER,
    1.1,
    [14, 6, 5, 7],
  );
};
