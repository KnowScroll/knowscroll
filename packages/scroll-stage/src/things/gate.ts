import { box, cuts, dot, line, shape, type Gouge } from '../pen/marks.js';
import { mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import type { DrawThing } from './look.js';

const HINGE = 41;

/** A gatepost of dressed stone with a cap and a ball. */
function pillar(pen: Pen, x: number, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, x - 9, -106, 18, 108, ink, 0.4);
  box(pen, x - 11, -6, 22, 8, ink, 0.3);
  box(pen, x - 12, -112, 24, 7, ink, 0.3);
  box(pen, x - 4, -118, 8, 7, ink, 0.2);
  dot(pen, x, -123, 7, ink);
  const joints: Gouge[] = [];
  for (let course = 0; course < 7; course += 1) joints.push([x - 8, -94 + course * 13, 16, 0.65, 0.02]);
  cuts(pen, mid, joints);
  cuts(pen, cut, [
    [x - 11, -110, 22, 0.8],
    [x - 8, -5, 16, 0.6],
    [x - 4.6, -126, 6, 1.1, -0.6],
    [x - 6.4, -102, 94, 0.6, Math.PI / 2],
  ]);
}

/**
 * One leaf of the iron gate, from its hinge at `side` towards the middle. As it opens it swings towards the reader: it grows narrow,
 * and its free edge grows taller.
 */
function leaf(pen: Pen, side: -1 | 1, open: number, tones: Tones): void {
  const width = mix(HINGE, 13, open);
  const free = side * (HINGE - width);
  const hinge = side * HINGE;
  const lift = mix(1, 1.1, open);
  const low = open * 4;
  /** The point at `share` of the way from the hinge, `up` units above the ground at the hinge. */
  const at = (share: number, up: number): readonly [number, number] => [
    hinge + (free - hinge) * share,
    low * share - up * mix(1, lift, share),
  ];
  const bars = 6;
  for (let bar = 0; bar <= bars; bar += 1) {
    const share = bar / bars;
    // The tops rise in a sweep towards the middle of the gate.
    const top = 78 + share ** 2 * 22;
    line(pen, [at(share, 2), at(share, top)], tones.ink, bar === 0 || bar === bars ? 3.4 : 2.2);
    const [x, y] = at(share, top);
    shape(
      pen,
      [
        [x - 2.6, y + 1],
        [x, y - 8],
        [x + 2.6, y + 1],
        [x, y + 3],
      ],
      tones.ink,
      0,
    );
  }
  for (const up of [8, 22, 66]) line(pen, [at(0, up), at(1, up)], tones.ink, 2.8);
  pen.beginPath();
  pen.moveTo(...at(0, 76));
  pen.quadraticCurveTo(...at(0.55, 77), ...at(1, 96));
  pen.stroke(tones.ink, 3);
  // A ring of scrolled iron in the middle of each leaf.
  const [x, y] = at(0.5, 44);
  pen.beginPath();
  pen.ellipse(x, y, Math.max(1.4, width * 0.2), 9, 0, 0, Math.PI * 2);
  pen.stroke(tones.ink, 2);
  dot(pen, ...at(0.9, 44), 2.2, tones.ink);
  cuts(pen, tones.cut, [[...at(0.02, 7), 70, 0.45, -Math.PI / 2]]);
}

export const gate: DrawThing = (pen, look) => {
  const { tones } = look;
  const open = look.is('open');
  pen.sprite(`gate posts ${tones.ink}`, { left: -66, top: -132, width: 132, height: 138 }, look.detail, (sheet) => {
    pillar(sheet, -50, tones);
    pillar(sheet, 50, tones);
  });
  const leaves = (sheet: Pen): void => {
    leaf(sheet, -1, open, tones);
    leaf(sheet, 1, open, tones);
  };
  if (open > 0 && open < 1) leaves(pen);
  else
    pen.sprite(
      `gate leaves ${open} ${tones.ink}`,
      { left: -52, top: -132, width: 104, height: 140 },
      look.detail,
      leaves,
    );
};
