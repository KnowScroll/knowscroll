import { box, cuts, dot, type Gouge } from '../pen/marks.js';
import { chance, clamp, mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import type { DrawThing } from './look.js';

const AREA = { left: -156, top: -96, width: 312, height: 116 };

interface Block {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** It falls out of the breach. */
  readonly loose: boolean;
}

/** Where the breach is widest at the top and narrows to its bottom course. */
const inBreach = (middle: number, y: number): boolean => y < -16 && Math.abs(middle + 8) < 8 + (-y - 16) * 0.86;

/** The wall as courses of stones or bricks, each course set off against the one below. */
function courses(width: number, height: number, count: number): Block[] {
  return Array.from({ length: count }, (_, course) => {
    const y = -(course + 1) * height;
    const offset = course % 2 === 0 ? 0 : width / 2;
    const blocks: Block[] = [];
    for (let left = -150 - offset; left < 150; left += width) {
      const x = Math.max(-150, left);
      const wide = Math.min(150, left + width) - x;
      if (wide > 2) blocks.push({ x, y, width: wide, height, loose: inBreach(x + wide / 2, y) });
    }
    return blocks;
  }).flat();
}

/** The teeth of a town wall. */
const MERLONS: readonly Block[] = Array.from({ length: 12 }, (_, index) => {
  const x = -127 + index * 22;
  return { x, y: -80, width: 13, height: 14, loose: inBreach(x + 6, -80) };
});

const LOOKS = {
  town: { blocks: [...courses(25, 13.2, 5), ...MERLONS], ragged: 0.45 },
  brick: { blocks: courses(15, 7, 10), ragged: 0.15 },
} as const;

/** One stone or brick, with the pale joint above it and at its side. */
function block(pen: Pen, { width, height }: Block, x: number, y: number, ragged: number, tones: Tones): void {
  box(pen, x - 0.3, y - 0.3, width + 0.6, height + 0.6, tones.ink, ragged);
  cuts(pen, tones.mid, [
    [x + 1, y + 0.9, width - 2.4, height > 10 ? 0.8 : 0.65],
    [x + width - 0.8, y + 1.6, height - 2.6, 0.65, Math.PI / 2],
  ]);
}

/** The towers at the ends of a town wall, or the piers of a brick one. */
function ends(pen: Pen, brick: boolean, tones: Tones): void {
  const { ink, cut } = tones;
  for (const x of brick ? [-139, 139] : [-138, 138]) {
    if (brick) {
      box(pen, x - 11, -78, 22, 80, ink, 0.2);
      box(pen, x - 13, -83, 26, 6, ink, 0.2);
      box(pen, x - 8, -88, 16, 6, ink, 0.3);
      dot(pen, x, -91, 5, ink);
      cuts(pen, cut, [
        [x - 12, -81.4, 24, 0.8],
        ...Array.from({ length: 9 }, (_, row): Gouge => [x - 8, -70 + row * 8, 14, 0.5]),
      ]);
      continue;
    }
    box(pen, x - 14, -80, 28, 82, ink, 0.5);
    for (const at of [-16, -4, 8]) box(pen, x + at, -90, 8, 11, ink, 0.3);
    cuts(pen, cut, [
      [x - 13, -77.6, 26, 0.9],
      [x - 9, -88, 6, 0.6],
      [x + 3, -88, 6, 0.6],
    ]);
    box(pen, x - 2.4, -62, 4.8, 16, tones.mid, 0.2);
  }
}

/** The coping along the top of a brick wall, but for the breach. */
const COPING: readonly Block[] = Array.from({ length: 10 }, (_, index) => {
  const x = -128 + index * 25.6;
  return { x, y: -75, width: 25.6, height: 5.4, loose: inBreach(x + 12, -75) };
});

/** Where a stone that has fallen lies. */
function lying(index: number): { readonly x: number; readonly y: number; readonly turn: number } {
  const x = -8 + (chance(index * 3 + 1) - 0.5) * 112;
  const heap = Math.max(0, 1 - Math.abs(x + 8) / 62);
  return { x, y: -3 - chance(index * 5 + 2) * 22 * heap, turn: (chance(index * 7 + 3) - 0.5) * 2.4 };
}

function fallingStones(
  pen: Pen,
  loose: readonly Block[],
  { broken, ragged, tones }: { broken: number; ragged: number; tones: Tones },
): void {
  loose.forEach((stone, index) => {
    // The top courses go first.
    const gone = clamp(broken * 1.7 - clamp((stone.y + 80) / 70) * 0.5 - chance(index) * 0.2);
    const fallen = gone ** 2;
    const rest = lying(index);
    pen.save();
    pen.translate(mix(stone.x + stone.width / 2, rest.x, gone), mix(stone.y + stone.height / 2, rest.y, fallen));
    pen.rotate(rest.turn * gone);
    block(pen, stone, -stone.width / 2, -stone.height / 2, ragged, tones);
    pen.restore();
  });
}

export const wall: DrawThing = (pen, look) => {
  const { tones } = look;
  const broken = look.is('broken');
  const brick = look.look === 'brick';
  const { blocks, ragged } = brick ? LOOKS.brick : LOOKS.town;
  const all: readonly Block[] = brick ? [...blocks, ...COPING] : blocks;
  const name = brick ? 'brick wall' : 'town wall';
  pen.sprite(`${name} ${tones.ink}`, AREA, look.detail, (sheet) => {
    for (const stone of all) if (!stone.loose) block(sheet, stone, stone.x, stone.y, ragged, tones);
    ends(sheet, brick, tones);
  });
  const loose = all.filter((stone) => stone.loose);
  const draw = (sheet: Pen): void => fallingStones(sheet, loose, { broken, ragged, tones });
  if (broken > 0 && broken < 1) draw(pen);
  else pen.sprite(`${name} breach ${broken} ${tones.ink}`, AREA, look.detail, draw);
};
