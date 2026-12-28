import { blob, cuts, dot, limb, line, outline, type Spot } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { crewHead } from './crew.js';
import { flagstaff, type Ship, type Voyage } from './ship.js';

const ROWLOCK: Spot = [-5, -25];

function hull(pen: Pen, { look, wreck }: Voyage): void {
  const { ink, cut, mid } = look.tones;
  pen.sprite(
    `boat rowing hull ${look.tones.ink}`,
    { left: -70, top: -40, width: 140, height: 44 },
    look.detail,
    (sheet) => {
      outline(
        sheet,
        [
          [-60, -28],
          [-52, -27],
          [-30, -22.5],
          [0, -21],
          [30, -23],
          [50, -28],
          [66, -37],
          [62, -24],
          [52, -9],
          [36, 0],
          [-38, 0],
          [-53, -9],
        ],
        0.5,
        3,
      );
      sheet.fill(ink);
      // Three strakes, each plank overlapping the one below, and the light along the gunwale.
      cuts(sheet, cut, [
        [-55, -24.6, 56, 1.1, 0.085],
        [1, -19.4, 58, 1.1, -0.2],
      ]);
      cuts(sheet, mid, [
        [-52, -17, 54, 1, 0.07],
        [2, -13.6, 52, 1, -0.16],
        [-47, -9.6, 50, 0.9, 0.04],
        [3, -7.8, 44, 0.9, -0.1],
      ]);
    },
  );
  if (wreck < 0.5) dot(pen, ROWLOCK[0], ROWLOCK[1], 1.8, ink);
}

/** An oar from the hands, over the rowlock, to a blade that dips on the pull and lifts on the way back. */
function oar(pen: Pen, hands: Spot, stroke: number, colour: string, edge: string | null): void {
  const lift = Math.max(0, -Math.sin(stroke)) * 9;
  const tip: Spot = [ROWLOCK[0] - 30 - Math.cos(stroke) * 13, 1 - lift];
  line(pen, [hands, ROWLOCK, tip], colour, 2.8);
  // The wood catches the light, or the oar is lost against the black hull.
  if (edge !== null) line(pen, [hands, ROWLOCK, tip], edge, 0.9);
  const angle = Math.atan2(tip[1] - ROWLOCK[1], tip[0] - ROWLOCK[0]);
  pen.save();
  pen.translate(tip[0], tip[1]);
  pen.rotate(angle);
  blob(
    pen,
    [
      [-7, 0],
      [-2, -3.2],
      [9, -3],
      [10, 2.6],
      [-1, 3],
    ],
    colour,
  );
  if (edge !== null)
    line(
      pen,
      [
        [-4, 0],
        [8, -0.2],
      ],
      edge,
      0.6,
    );
  pen.restore();
}

/** He sits with his back to the bow, as rowers do, and swings from the hips. */
function rower(pen: Pen, { look, stroke }: Voyage): void {
  const { ink, cut } = look.tones;
  const swing = Math.cos(stroke) * 0.5 + 0.5;
  // When she goes down he drops the oar and throws up his arms for help.
  const alarm = look.is('sinking');
  const hip: Spot = [14, -25];
  const neck: Spot = [hip[0] - 14 + swing * 17, -48 + Math.abs(swing - 0.5) * 2];
  const atOar: Spot = [ROWLOCK[0] - 15 + swing * 12, -37 + Math.max(0, -Math.sin(stroke)) * 3];
  const wave = Math.sin(look.time * 6) * 3;
  const hands: Spot = [mix(atOar[0], neck[0] - 10 + wave, alarm), mix(atOar[1], neck[1] - 17, alarm)];
  limb(pen, hip, [-1, -34], 8.5, 6.5, ink);
  limb(pen, [-1, -34], [-12, -22], 6.5, 4.5, ink);
  limb(pen, hip, neck, 10.5, 12.5, ink);
  crewHead(pen, [neck[0] - 2, neck[1] - 7.5], 5, -1, 'cap', ink);
  const elbow: Spot = [mix(neck[0] - 3 + swing * 7, neck[0] - 11, alarm), mix(neck[1] + 11, neck[1] - 4, alarm)];
  limb(pen, [neck[0] - 1, neck[1] + 3], elbow, 5.6, 3.6, ink);
  limb(pen, elbow, hands, 3.6, 2.6, ink);
  if (alarm > 0.01) limb(pen, [neck[0] + 2, neck[1] + 3], [neck[0] + 12 - wave, neck[1] - 16 * alarm], 4.6, 2.6, ink);
  // The braces and the fold of the shirt.
  cuts(pen, cut, [
    [neck[0] + 1.6, neck[1] + 3, 15, 0.6, Math.atan2(hip[1] - neck[1], hip[0] - neck[0])],
    [neck[0] - 2.4, neck[1] + 4, 8, 0.55, 1.1],
  ]);
  oar(pen, alarm > 0.5 ? [ROWLOCK[0] + 14, ROWLOCK[1] - 8] : atOar, stroke, ink, cut);
}

export const rowing: Ship = {
  draw: (pen, voyage) => {
    const { look, wreck, stroke } = voyage;
    // The far oar shows beyond the hull, a shade lighter.
    oar(pen, [-6, -30], stroke + 0.35, look.tones.mid, null);
    flagstaff(pen, -56, -26, 22, look);
    hull(pen, voyage);
    if (wreck > 0.4) oar(pen, [34, -22 + wreck * 4], 2.4, look.tones.ink, look.tones.cut);
    else rower(pen, voyage);
  },
  breakAt: 12,
  fires: [
    { x: -28, y: -21, width: 26, height: 40, seed: 1 },
    { x: 30, y: -23, width: 20, height: 28, seed: 4 },
  ],
};
