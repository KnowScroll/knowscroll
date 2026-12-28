import { box, cuts, pane, shape, smoke, type Gouge } from '../../pen/marks.js';
import { chance, clamp, ease, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { DARK_TONES, INK, WARM, YELLOW } from '../../pen/tones.js';
import { THING_ART } from '../../things/index.js';
import type { Look } from '../../things/look.js';
import { along, WHOLE } from './places.js';

/** The town the people live in: a wall around a lit place, with roofs behind it. The pen stands in its middle. */
interface Town {
  readonly rx: number;
  readonly ry: number;
  /** 0 for a small town, 1 for a great one. */
  readonly grown: number;
  readonly time: number;
}

/** Half the width of the gate, as an angle. */
const GATE = 0.17;

const still = (look: string): Look => ({
  time: 0,
  is: (state) => (state === 'dark' ? 1 : 0),
  look,
  count: 1,
  sign: '',
  thread: false,
  moving: 0,
  travelled: 0,
  detail: 0.5,
  tones: DARK_TONES,
  seed: 3,
});
const HOUSES = [
  { art: 'house', look: 'cottage', size: 0.46 },
  { art: 'house', look: 'town', size: 0.44 },
  { art: 'church', look: '', size: 0.36 },
  { art: 'house', look: 'cottage', size: 0.52 },
  { art: 'house', look: 'town', size: 0.5 },
] as const;

/** Roofs stand on the far edge, so that the wall hides their feet. */
function drawRoofs(pen: Pen, { rx, ry, grown }: Town): void {
  const count = Math.round(mix(5, 11, grown));
  for (let index = 0; index < count; index += 1) {
    const across = count === 1 ? 0 : (index / (count - 1)) * 2 - 1;
    const x = across * rx * 0.72;
    const y = -Math.sqrt(1 - (across * 0.72) ** 2) * ry;
    const house = HOUSES[index % HOUSES.length] ?? HOUSES[0];
    const size = house.size * mix(0.92, 1.05, chance(index + count));
    pen.save();
    pen.translate(x, y + 3);
    pen.scale(size);
    THING_ART[house.art]?.(pen, still(house.look));
    pen.restore();
  }
}

function drawChimneys(pen: Pen, { rx, ry, grown, time }: Town): void {
  [-0.16, 0.2, 0.55].forEach((across, index) => {
    const risen = ease(index * 0.25, 0.4 + index * 0.25, grown);
    if (risen <= 0.01) return;
    const x = across * rx;
    const y = -Math.sqrt(1 - across * across) * ry;
    pen.save();
    pen.fade(risen);
    smoke(pen, { x, y: y - 52, puffs: 5, size: 6, rise: 44, wind: 30, seed: index, speed: 0.09 }, time, WARM[3], 0.8);
    shape(
      pen,
      [
        [x - 3.4, y + 4],
        [x - 2.2, y - 52],
        [x + 2.2, y - 52],
        [x + 3.4, y + 4],
      ],
      INK,
      0.2,
    );
    cuts(pen, WARM[1], [[x + 0.6, y - 46, 1.2, 14, 0]]);
    pen.restore();
  });
}

/** The floor inside, in the light. */
export function drawLight(pen: Pen, rx: number, ry: number): void {
  pen.beginPath();
  pen.ellipse(0, 0, rx, ry, 0, 0, WHOLE);
  pen.fill('#FFE792');
  cuts(
    pen,
    '#F8D65C',
    Array.from({ length: 70 }, (_, index): Gouge => {
      const angle = chance(index) * WHOLE;
      const out = Math.sqrt(chance(index + 70)) * 0.88;
      return [Math.cos(angle) * out * rx - 9, Math.sin(angle) * out * ry, 18, 0.7];
    }),
  );
}

/** A piece of the wall with its teeth, from one angle to another. */
function drawWall(pen: Pen, { rx, ry }: Town, from: number, to: number, height: number): void {
  const at = (angle: number, up: number): readonly [number, number] => [
    Math.cos(angle) * rx,
    Math.sin(angle) * ry - up,
  ];
  const teeth = Math.round((Math.abs(to - from) * rx) / 6);
  const foot = along(from, to, 44).map((angle) => at(angle, -3));
  const top = along(to, from, teeth * 2).flatMap((angle, index, all) => {
    const next = all[index + 1] ?? angle;
    const up = height - (index % 2 === 0 ? 0 : 4.4);
    return [at(angle, up), at(next, up)];
  });
  pen.beginPath();
  [...foot, ...top].forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.fill(INK);
  const stones = Math.round((Math.abs(to - from) * rx) / 5);
  cuts(
    pen,
    WARM[2],
    Array.from({ length: stones }, (_, index): Gouge => {
      const angle = mix(from, to, (index + 0.5) / stones);
      const [x, y] = at(angle, height - 8 - (index % 3) * 4.2);
      return [
        x - 2.4,
        Math.min(y, Math.sin(angle) * ry + 1),
        5,
        0.5,
        Math.cos(angle) * Math.sin(angle) > 0 ? -0.1 : 0.1,
      ];
    }),
  );
}

function drawGate(pen: Pen, { rx, ry }: Town): void {
  const x = Math.sin(GATE) * rx;
  const y = Math.cos(GATE) * ry;
  for (const side of [-1, 1]) {
    box(pen, side * x - 7, y - 31, 14, 35, INK, 0.3);
    shape(
      pen,
      [
        [side * x - 9, y - 30],
        [side * x, y - 43],
        [side * x + 9, y - 30],
      ],
      INK,
      0.2,
    );
    pane(pen, { x: side * x - 2, y: y - 24, width: 4, height: 8 }, YELLOW);
  }
}

/** Everything behind the people inside. */
export function drawTownBehind(pen: Pen, town: Town): void {
  drawRoofs(pen, town);
  drawChimneys(pen, town);
  drawLight(pen, town.rx, town.ry);
  drawWall(pen, town, Math.PI, WHOLE, 14);
}

/** The near wall, before the feet of those who stand at it. */
export function drawTownBefore(pen: Pen, town: Town): void {
  const quarter = Math.PI / 2;
  const gate = clamp(GATE, 0, quarter);
  drawWall(pen, town, 0, quarter - gate, 17);
  drawWall(pen, town, quarter + gate, Math.PI, 17);
  drawGate(pen, town);
}
