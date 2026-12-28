import { dot, line, ring } from '../../pen/marks.js';
import { clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { faded, stuffOf, threadGlow, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The size of a tooth, the same for every wheel, so that any two of them mesh. */
const MODULE = 4.2;
const DEPTH = 2.7;

interface Gear {
  readonly x: number;
  readonly y: number;
  readonly teeth: number;
  /** Where one of its teeth points, in radians. */
  readonly turn: number;
}

const radiusOf = (teeth: number): number => (MODULE * teeth) / 2;

/** One wheel: the toothed rim as a single shape with its inside left open, then spokes and hub. */
function wheel(pen: Pen, { x, y, teeth, turn }: Gear, stuff: Stuff): void {
  const radius = radiusOf(teeth);
  const pitch = TAU / teeth;
  const at = (angle: number, out: number): readonly [number, number] => [
    x + Math.cos(angle) * out,
    y + Math.sin(angle) * out,
  ];
  pen.beginPath();
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const middle = turn + tooth * pitch;
    const flank = [
      at(middle - pitch * 0.3, radius - DEPTH),
      at(middle - pitch * 0.15, radius + DEPTH),
      at(middle + pitch * 0.15, radius + DEPTH),
      at(middle + pitch * 0.3, radius - DEPTH),
      at(middle + pitch * 0.5, radius - DEPTH),
    ];
    for (const [index, [px, py]] of flank.entries()) {
      if (tooth === 0 && index === 0) pen.moveTo(px, py);
      else pen.lineTo(px, py);
    }
  }
  pen.closePath();
  // The inner edge runs the other way round, so that it stays open.
  const inner = radius * 0.66;
  pen.moveTo(x + inner, y);
  for (let step = 1; step <= 36; step += 1) pen.lineTo(...at(-(step / 36) * TAU, inner));
  pen.closePath();
  pen.fill(stuff.thread ? stuff.body : INK);
  pen.stroke(INK, 1.1);
  const spokes = teeth > 9 ? 5 : 4;
  for (let spoke = 0; spoke < spokes; spoke += 1) {
    const angle = turn + (spoke / spokes) * TAU;
    const [from, to] = [at(angle, radius * 0.22), at(angle, inner + 1)];
    line(pen, [from, to], INK, radius * 0.19);
    if (stuff.thread) line(pen, [from, to], stuff.body, radius * 0.11);
  }
  ring(pen, x, y, radius * 0.77, 0.7, stuff.thread ? INK : stuff.cut);
  dot(pen, x, y, radius * 0.27 + 0.8, INK);
  dot(pen, x, y, radius * 0.27, stuff.thread ? stuff.mid : INK);
  ring(pen, x, y, radius * 0.17, 0.8, stuff.cut);
  dot(pen, x, y, radius * 0.08, PAPER);
  pen.beginPath();
  pen.arc(x, y, radius - DEPTH - 1.6, -2.5, -1.4);
  pen.stroke(stuff.thread ? PAPER : stuff.cut, 1);
}

/** Where the next wheel must stand on its pin to be driven by `by`, from the direction `toward`, and how it is turned. */
function driven(by: Gear, teeth: number, toward: number): Gear {
  const reach = radiusOf(by.teeth) + radiusOf(teeth);
  const pitchBy = TAU / by.teeth;
  const pitch = TAU / teeth;
  // A tooth of one must sit in a gap of the other where they touch; as `by` turns, this turns the other way.
  const turn = toward + Math.PI - (0.5 - (toward - by.turn) / pitchBy) * pitch;
  return { x: by.x + Math.cos(toward) * reach, y: by.y + Math.sin(toward) * reach, teeth, turn };
}

/** One to three gear wheels in mesh: each one drives the next, the other way round and faster the smaller it is. */
export const gear: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const count = clamp(look.count, 1, 3);
  const turn = 0.2 + look.time * 0.7 * look.is('turning');
  threadGlow(pen, stuff, 0, -44, 62);
  // Alone, the first wheel fills the place; it draws back to make room for the others.
  const alone = clamp(2 - count);
  const first: Gear = { x: mix(-14, 0, alone), y: mix(-27, -42, alone), teeth: 12, turn };
  pen.save();
  pen.translate(first.x, first.y);
  pen.scale(1 + 0.45 * alone);
  wheel(pen, { ...first, x: 0, y: 0 }, stuff);
  pen.restore();
  if (count <= 1) return;
  const second = driven(first, 8, -Math.PI / 6);
  faded(pen, clamp(count - 1), () => wheel(pen, second, stuff));
  if (count > 2) faded(pen, count - 2, () => wheel(pen, driven(second, 7, -Math.PI * 0.75), stuff));
};
