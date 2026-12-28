import { box, curve, cuts, dot, line, outline, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Look } from '../look.js';
import { paintName } from './name.js';
import { flagstaff, pennant, type Ship, type Voyage } from './ship.js';

/** One square sail: where its yard hangs, how deep the cloth is and half its width. */
type Sail = readonly [top: number, foot: number, half: number];

interface Mast {
  readonly x: number;
  readonly deck: number;
  readonly head: number;
  /** How it falls when she is wrecked. */
  readonly fall: number;
  readonly sails: readonly Sail[];
}

const MASTS: readonly Mast[] = [
  {
    x: -36,
    deck: -36,
    head: -75,
    fall: -0.75,
    sails: [
      [-55, -43, 10],
      [-69, -58, 8],
    ],
  },
  {
    x: -5,
    deck: -23,
    head: -89,
    fall: 0.5,
    sails: [
      [-51, -31, 15.5],
      [-70, -54, 12.5],
      [-84, -73, 8.5],
    ],
  },
  {
    x: 27,
    deck: -28,
    head: -83,
    fall: 0.85,
    sails: [
      [-53, -36, 13.5],
      [-69, -56, 10.5],
      [-80, -72, 7],
    ],
  },
];

/** The high stern to the left, the low waist, the raised forecastle and the beak of the bow. */
const HULL: readonly Spot[] = [
  [-63, -42],
  [-42, -39],
  [-39, -28],
  [-20, -23],
  [18, -23],
  [22, -29],
  [45, -31],
  [52, -25],
  [63, -26],
  [51, -17],
  [50, -7],
  [42, 0],
  [-50, 0],
  [-58, -9],
  [-62, -26],
];

/** A square sail bellying towards the bow. Wrecked, its foot hangs in rags. */
function squareSail(pen: Pen, x: number, [top, foot, half]: Sail, { look, wreck }: Voyage): void {
  const { ink, paper, mid } = look.tones;
  const deep = foot - top;
  pen.beginPath();
  pen.moveTo(x - half, top);
  pen.lineTo(x + half, top);
  pen.quadraticCurveTo(x + half + 6, top + deep * 0.55, x + half + 1, foot);
  // The foot of a sound sail is one hollow curve; a torn one hangs in points.
  if (wreck < 0.05) pen.quadraticCurveTo(x + 2, foot - 6, x - half + 1, foot);
  else {
    for (let step = 4; step >= 0; step -= 1) {
      const along = x - half + (step / 5) * half * 2;
      const rag = wreck * (step % 2 === 0 ? 0.6 : -0.15) * deep * (0.5 + chance(step + half));
      pen.quadraticCurveTo(along + half * 0.2, foot - 3 - rag * 0.4, along, foot - rag);
    }
  }
  pen.quadraticCurveTo(x - half + 3, top + deep * 0.5, x - half, top);
  pen.closePath();
  pen.stroke(ink, 1.8);
  pen.fill(paper);
  for (const share of [-0.45, 0.05, 0.55]) {
    pen.beginPath();
    pen.moveTo(x + half * share, top + 1);
    pen.quadraticCurveTo(x + half * share + 4, top + deep * 0.5, x + half * share + 1, foot - 4 - wreck * deep * 0.4);
    pen.stroke(mid, 0.6);
  }
  line(
    pen,
    [
      [x - half - 2.4, top],
      [x + half + 2.4, top],
    ],
    ink,
    2,
  );
}

function mast(pen: Pen, { x, deck, head, fall, sails }: Mast, voyage: Voyage): void {
  const { ink } = voyage.look.tones;
  const snap = mix(deck, head, 0.2);
  line(
    pen,
    [
      [x, deck + 4],
      [x, snap],
    ],
    ink,
    3.4,
  );
  pen.save();
  pen.translate(x, snap);
  pen.rotate(voyage.wreck * fall);
  pen.translate(-x, -snap);
  line(
    pen,
    [
      [x, snap],
      [x, head],
    ],
    ink,
    2.4,
  );
  for (const sail of sails) squareSail(pen, x, sail, voyage);
  // The fighting top above the lowest sail.
  const [lowest] = sails;
  if (lowest) box(pen, x - 4.4, lowest[0] - 3, 8.8, 2.4, ink);
  pen.restore();
}

/** Stays fore and aft, the bowsprit and the jib set on it. */
function rigging(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, paper } = look.tones;
  line(
    pen,
    [
      [48, -28],
      [70, -43],
    ],
    ink,
    2.4,
  );
  if (wreck > 0.5) return;
  pen.beginPath();
  pen.moveTo(31, -77);
  pen.quadraticCurveTo(54, -62, 67, -42);
  pen.quadraticCurveTo(52, -46, 42, -39);
  pen.closePath();
  pen.stroke(ink, 1.6);
  pen.fill(paper);
  for (const stay of [
    [
      [27, -83],
      [70, -43],
    ],
    [
      [-5, -89],
      [27, -53],
    ],
    [
      [-36, -75],
      [-5, -45],
    ],
    [
      [-36, -75],
      [-62, -41],
    ],
    [
      [-5, -89],
      [-30, -32],
    ],
  ] as const) {
    line(pen, stay, ink, 0.55);
  }
}

/** A row of open gun ports: pale edged, each with its muzzle run out and its lid lifted. */
function ports(pen: Pen, from: number, to: number, y: number, { tones }: Look): void {
  const { ink, paper } = tones;
  for (let x = from; x <= to; x += 9.6) {
    box(pen, x - 3, y - 2.8, 6, 5.6, paper, 0);
    box(pen, x - 2, y - 1.8, 4, 3.6, ink, 0);
    dot(pen, x + 1, y + 0.2, 1.7, ink);
    dot(pen, x + 1, y + 0.2, 0.6, paper);
    line(
      pen,
      [
        [x - 3, y - 3.4],
        [x + 3.4, y - 4.6],
      ],
      paper,
      0.7,
    );
  }
}

/** The windows of the great cabin and the lantern over the stern. */
function stern(pen: Pen, { tones }: Look): void {
  const { ink, paper, cut } = tones;
  for (let pane = 0; pane < 3; pane += 1) box(pen, -59 + pane * 6, -35 + pane * 0.5, 4.2, 6, paper, 0);
  line(
    pen,
    [
      [-61.4, -37.4],
      [-41, -34.6],
    ],
    cut,
    1,
  );
  line(
    pen,
    [
      [-61, -27],
      [-40, -25],
    ],
    cut,
    1,
  );
  line(
    pen,
    [
      [-63, -42],
      [-63, -47],
    ],
    ink,
    1.6,
  );
  dot(pen, -63, -48.6, 2.4, ink);
  dot(pen, -63, -48.6, 1, paper);
}

/** A great timber hull with its two decks of guns, and her name where the lower guns would be. */
function hull(pen: Pen, { look }: Voyage): void {
  const { ink, cut, mid, paper } = look.tones;
  const key = `boat man-of-war hull ${look.sign} ${ink}`;
  pen.sprite(key, { left: -72, top: -54, width: 144, height: 58 }, look.detail, (sheet) => {
    outline(sheet, HULL, 0.3, 7);
    sheet.fill(ink);
    cuts(sheet, cut, [
      [-38, -23.4, 26, 0.8, 0.1],
      [-18, -21.4, 62, 0.9, -0.01],
      [24, -27, 20, 0.7, -0.08],
    ]);
    cuts(sheet, mid, [[-54, -2.4, 98, 0.9, 0]]);
    stern(sheet, look);
    ports(sheet, -30, 40, -16, look);
    if (look.sign === '') ports(sheet, -44, 36, -7, look);
    else {
      ports(sheet, -44, -44, -7, look);
      ports(sheet, 45, 45, -7, look);
      paintName(sheet, look.sign, 5, -4, 68, paper);
    }
    // The carved figure under the bowsprit.
    curve(sheet, [
      [53, -24],
      [58, -29],
      [63, -26],
      [59, -20],
    ]);
    sheet.fill(ink);
    line(
      sheet,
      [
        [53, -21],
        [62, -26],
      ],
      paper,
      0.8,
    );
  });
}

export const manOfWar: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck } = voyage;
    rigging(pen, voyage);
    for (const one of MASTS) mast(pen, one, voyage);
    if (wreck < 0.5) pennant(pen, -5, -91, 17, look);
    flagstaff(pen, -58, -40, 21, look);
    hull(pen, voyage);
  },
  breakAt: 10,
  fires: [
    { x: -12, y: -23, width: 26, height: 48, seed: 3 },
    { x: -44, y: -40, width: 20, height: 34, seed: 8 },
    { x: 34, y: -30, width: 20, height: 36, seed: 11 },
  ],
};
