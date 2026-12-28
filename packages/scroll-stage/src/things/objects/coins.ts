import { chance, clamp, ease, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { faded, stuffOf, threadGlow, turned, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

const RADIUS = 6.2;
/** How thick one coin is, and so how much higher the next one lies. */
const THICK = 2.5;
const COLUMNS = [0, -13.4, 13.4, -6.7, 6.7, -22, 22] as const;

interface Lie {
  readonly x: number;
  readonly y: number;
  /** How far it leans, and how much of its face is seen: 0.34 lying flat, 1 on edge. */
  readonly tilt: number;
  readonly face: number;
}

/** Where coin `index` lies in the stacks: the columns fill in turn, so that a few coins make a few short piles. */
function stacked(index: number, count: number): Lie {
  const used = Math.min(COLUMNS.length, Math.max(1, Math.ceil(count / 5)));
  const column = index % used;
  const level = Math.floor(index / used);
  // The two columns between stand a little forward.
  const forward = column === 3 || column === 4 ? 2.6 : 0;
  return { x: COLUMNS[column]! + (chance(index) - 0.5) * 1.3, y: -4.2 - level * THICK + forward, tilt: 0, face: 0.34 };
}

/** Where the same coin comes to rest when the pile goes over: flat for the most part, a few still up on their edges. */
function spilled(index: number): Lie {
  const onEdge = chance(index + 40) < 0.13;
  const x = (chance(index + 3) - 0.5) * 52;
  const depth = chance(index + 11);
  return {
    x,
    y: onEdge ? -8 - depth * 2 : -4.4 - depth * 9 * (1 - Math.abs(x) / 40),
    tilt: (chance(index + 19) - 0.5) * (onEdge ? 0.7 : 0.45),
    face: onEdge ? 0.9 : 0.34 + chance(index + 23) * 0.14,
  };
}

/** One coin: its milled edge under it and its face with a rim and the mark struck in the middle. */
function coin(pen: Pen, { x, y, tilt, face }: Lie, { thread, body, cut }: Stuff): void {
  const skin = thread ? body : INK;
  const mark = thread ? INK : cut;
  turned(pen, x, y, tilt, () => {
    const high = RADIUS * face;
    pen.beginPath();
    pen.ellipse(0, THICK * (1 - face * 0.6), RADIUS, high, 0, 0, Math.PI);
    pen.lineTo(-RADIUS, 0);
    pen.ellipse(0, 0, RADIUS, high, 0, Math.PI, 0);
    pen.fill(thread ? '#C99A17' : INK);
    pen.stroke(INK, 0.7);
    pen.beginPath();
    for (let groove = -3; groove <= 3; groove += 1) {
      const gx = groove * 1.6;
      const top = high * Math.sqrt(Math.max(0, 1 - (gx / RADIUS) ** 2));
      pen.moveTo(gx, top + 0.3);
      pen.lineTo(gx, top + THICK * (1 - face * 0.6) - 0.3);
    }
    pen.stroke(mark, 0.45);
    pen.beginPath();
    pen.ellipse(0, 0, RADIUS, high, 0, 0, Math.PI * 2);
    pen.fill(skin);
    pen.stroke(thread ? INK : PAPER, 0.55);
    pen.beginPath();
    pen.ellipse(0, 0, RADIUS * 0.66, high * 0.66, 0, 0, Math.PI * 2);
    pen.stroke(mark, 0.45);
    pen.beginPath();
    pen.moveTo(-1.7, 0);
    pen.lineTo(1.7, 0);
    pen.moveTo(0, -RADIUS * face * 0.4);
    pen.lineTo(0, RADIUS * face * 0.4);
    pen.stroke(mark, 0.7);
  });
}

/** Coins in neat stacks, or thrown down and spread; each one goes its own way from the first to the second. */
export const coins: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const count = clamp(look.count, 1, 60);
  const gone = ease(0, 1, look.is('spilled'));
  threadGlow(pen, stuff, 0, -12, 44);
  // A few coins lie close together and all near the front: drawn large, a far one would seem to float.
  const spread = Math.min(1, count / 8);
  const lies = Array.from({ length: Math.ceil(count) }, (_, index) => {
    const from = stacked(index, Math.ceil(count));
    const to = spilled(index);
    // On the way each coin hops, the higher ones further.
    const hop = Math.sin(gone * Math.PI) * (3 + chance(index + 31) * 7);
    return {
      x: mix(from.x, to.x, gone) * spread,
      y: mix(from.y, -4.4 + (to.y + 4.4) * spread, gone) - hop,
      tilt: mix(from.tilt, to.tilt, gone) + Math.sin(gone * Math.PI) * (chance(index) - 0.5) * 2,
      face: mix(from.face, to.face, gone),
      index,
    };
  });
  // The ones behind first: higher in the picture is farther off once they lie on the table.
  const order = gone > 0.5 ? [...lies].sort((a, b) => a.y - b.y) : lies;
  // One or a few coins are drawn larger, so that they still fill their place.
  const large = 1 + clamp((8 - count) / 7) * 1.3;
  pen.save();
  pen.scale(large);
  for (const lie of order) {
    const newest = lie.index === Math.ceil(count) - 1;
    faded(pen, newest ? count - Math.ceil(count) + 1 : 1, () => coin(pen, lie, stuff));
  }
  pen.restore();
};
