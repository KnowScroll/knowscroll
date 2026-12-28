import type { MapFrame, MapSpot, MapTraveller } from '@knowscroll/scroll-model/stage';
import { dot, line } from '../pen/marks.js';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { MapColours } from './colours.js';

/** Roads, wires and journeys: everything that goes from one place to another. */

interface Way {
  readonly from: MapSpot;
  readonly bend: MapSpot;
  readonly to: MapSpot;
}
const wayBetween = (from: MapSpot, to: MapSpot, rise: number): Way => ({
  from,
  bend: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - rise },
  to,
});
const along = ({ from, bend, to }: Way, share: number): MapSpot => {
  const rest = 1 - share;
  return {
    x: rest * rest * from.x + 2 * rest * share * bend.x + share * share * to.x,
    y: rest * rest * from.y + 2 * rest * share * bend.y + share * share * to.y,
  };
};
const trace = (way: Way, from: number, to: number): readonly (readonly [number, number])[] =>
  Array.from({ length: 25 }, (_, index) => {
    const spot = along(way, from + ((to - from) * index) / 24);
    return [spot.x, spot.y] as const;
  });

/** Lines that grow towards the place they lead to; small lights run along them. */
export function drawJoins(pen: Pen, joins: MapFrame['joins'], time: number): void {
  for (const [index, { from, to, drawn }] of joins.entries()) {
    if (drawn <= 0.01) continue;
    const way = wayBetween(from, to, 16);
    pen.save();
    pen.fade(0.55);
    line(pen, trace(way, 0, drawn), YELLOW, 1.6);
    pen.restore();
    if (drawn < 0.98) continue;
    for (let each = 0; each < 2; each += 1) {
      const { x, y } = along(way, (time * 0.16 + chance(index) + each / 2) % 1);
      dot(pen, x, y, 2.2, YELLOW);
    }
  }
}

/** The small figures that travel, about 26 wide, each facing right with its foot at 0,0. */
const TRAVELLERS: Readonly<Record<MapTraveller, (pen: Pen, time: number, pale: string) => void>> = {
  ship: (pen, _, pale) => {
    pen.beginPath();
    pen.moveTo(-14, -5);
    pen.quadraticCurveTo(-10, 3, 0, 3);
    pen.quadraticCurveTo(12, 3, 16, -7);
    pen.fill(INK);
    for (const [x, height] of [
      [-6, 22],
      [5, 26],
    ] as const) {
      line(
        pen,
        [
          [x, -4],
          [x, -height],
        ],
        INK,
        1.4,
      );
      pen.beginPath();
      pen.moveTo(x + 1, -height + 1);
      pen.quadraticCurveTo(x + 12, -height * 0.5, x + 1, -7);
      pen.fill(pale);
    }
  },
  coach: (pen) => {
    pen.beginPath();
    pen.rect(-14, -14, 13, 10);
    pen.rect(3, -9, 9, 5);
    pen.rect(10, -13, 4, 5);
    pen.fill(INK);
    line(
      pen,
      [
        [-1, -7],
        [4, -7],
      ],
      INK,
      1,
    );
    for (const x of [4, 10])
      line(
        pen,
        [
          [x, -5],
          [x, 0],
        ],
        INK,
        1.4,
      );
    for (const x of [-11, -4]) dot(pen, x, -3, 3, INK);
  },
  train: (pen, _, pale) => {
    pen.beginPath();
    pen.rect(-20, -10, 11, 8);
    pen.rect(-7, -10, 11, 8);
    pen.rect(6, -9, 11, 7);
    pen.rect(6, -14, 5, 6);
    pen.rect(13, -14, 2.4, 6);
    pen.fill(INK);
    pen.beginPath();
    for (const x of [-18, -14, -5, -1]) pen.rect(x, -8, 2, 2.6);
    pen.fill(pale);
    for (const x of [-18, -12, -5, 1, 8, 14]) dot(pen, x, -1.4, 1.8, INK);
  },
  walkers: (pen, time) => {
    for (const [index, x] of [-9, 0, 9].entries()) {
      const step = Math.sin(time * 5 + index) * 2.4;
      dot(pen, x, -14, 2.2, INK);
      line(
        pen,
        [
          [x, -12],
          [x, -6],
        ],
        INK,
        3.4,
      );
      line(
        pen,
        [
          [x, -6],
          [x - step, 0],
        ],
        INK,
        1.6,
      );
      line(
        pen,
        [
          [x, -6],
          [x + step, 0],
        ],
        INK,
        1.6,
      );
    }
  },
  riders: (pen, time) => {
    for (const [index, x] of [-9, 8].entries()) {
      const step = Math.sin(time * 9 + index * 2) * 2.6;
      pen.beginPath();
      pen.rect(x - 6, -9, 11, 4.4);
      pen.rect(x + 3, -13, 3.4, 5);
      pen.rect(x - 2, -15, 3.4, 7);
      pen.fill(INK);
      dot(pen, x - 0.4, -16.6, 1.9, INK);
      line(
        pen,
        [
          [x - 4, -5],
          [x - 4 - step, 0],
        ],
        INK,
        1.3,
      );
      line(
        pen,
        [
          [x + 3, -5],
          [x + 3 + step, 0],
        ],
        INK,
        1.3,
      );
    }
  },
  plane: (pen) => {
    pen.beginPath();
    pen.moveTo(-14, -15);
    pen.lineTo(12, -15);
    pen.quadraticCurveTo(17, -12, 12, -10);
    pen.lineTo(-11, -10);
    pen.fill(INK);
    pen.beginPath();
    pen.moveTo(-2, -13);
    pen.lineTo(-9, -3);
    pen.lineTo(-5, -3);
    pen.lineTo(5, -12);
    pen.moveTo(-13, -14);
    pen.lineTo(-17, -21);
    pen.lineTo(-13, -21);
    pen.lineTo(-8, -14);
    pen.fill(INK);
  },
  signal: (pen, time) => {
    pen.glow(0, -4, 16 + Math.sin(time * 6) * 3, YELLOW_RGB, 0.7);
    dot(pen, 0, -4, 3.6, YELLOW);
  },
};

/** A journey: the way it takes, and the traveller on it. A still picture shows it a little beyond the middle. */
export function drawTravel(pen: Pen, travel: MapFrame['travel'], time: number, colours: MapColours): void {
  if (travel === null) return;
  const way = wayBetween(travel.from, travel.to, 34);
  const share = (0.58 + time * 0.045) % 1;
  const spot = along(way, 0.12 + share * 0.76);
  pen.save();
  pen.fade(travel.alpha);
  pen.beginPath();
  trace(way, 0.12, 0.88).forEach(([x, y], index) => (index === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  pen.stroke(colours.words, 1.8, [5, 6]);
  pen.fade(clamp(Math.min(share, 1 - share) * 9));
  pen.translate(spot.x, spot.y + 4);
  if (travel.to.x < travel.from.x) pen.scale(-1.25, 1.25);
  else pen.scale(1.25);
  TRAVELLERS[travel.by](pen, time, colours.house);
  pen.restore();
}
