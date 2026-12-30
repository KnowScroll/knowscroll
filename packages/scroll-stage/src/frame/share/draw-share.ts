import { sizeOnCover, STAGE_WIDTH, type SceneFrame } from '@knowscroll/scroll-model/stage';
import { cuts, type Gouge } from '../../pen/marks.js';
import { chance, clamp, ease, mix } from '../../pen/numbers.js';
import { paintAcross } from '../../pen/paint-across.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, type Tones, YELLOW_RGB } from '../../pen/tones.js';
import { drawPerson } from '../../things/person/index.js';
import { castOfYear, type When } from '../cast-of-year.js';
import { drawTitlePaper, sizeUnderTitle } from '../sheet.js';
import type { FrameView } from '../view.js';
import { between, MIDDLE, type Place, placesFor, reachOf } from './places.js';
import { drawLight, drawTownBefore, drawTownBehind } from './town.js';

type Share = NonNullable<SceneFrame['share']>;

const INSIDE: Tones = { ink: INK, cut: PAPER, mid: '#6B655A', paper: PAPER };
const OUTSIDE: Tones = { ink: '#7E745D', cut: '#E9DCBB', mid: '#A2977F', paper: '#E9DCBB' };
const MEMBERS = ['man', 'woman', 'worker', 'lady', 'woman', 'worker', 'woman', 'boy', 'gentleman', 'old-man'] as const;
/** How large a person is here, and how many drawings one stride is cut into. */
const SIZE = 0.52;
/** How high the people reach at the back, and the roofs of the largest town. */
const HEIGHT = 300;
const STRIDE = { length: 27, drawings: 6 };

/** One person now: where they are, and whether they walk. */
interface Standing {
  readonly place: Place;
  readonly x: number;
  readonly y: number;
  readonly walking: boolean;
  readonly inside: boolean;
  readonly right: boolean;
  readonly gone: number;
}

function standingOf(place: Place, { from, to, share }: Share['part']): Standing {
  const { index, inside, outside, delay } = place;
  const least = Math.min(from, to);
  const most = Math.max(from, to);
  const moves = index >= least && index < most;
  const came = ease(delay, delay + 0.62, to >= from ? share : 1 - share);
  const now = moves ? came : index < least ? 1 : 0;
  const spot = between(outside, inside, now);
  const walking = moves && came > 0 && came < 1;
  return {
    place,
    ...spot,
    walking,
    inside: now > 0.72,
    right: walking ? inside.x >= outside.x === to >= from : index % 2 === 1,
    gone: came * Math.hypot(inside.x - outside.x, inside.y - outside.y),
  };
}

function drawOne(pen: Pen, { place, x, y, walking, inside, right, gone }: Standing, cast: readonly string[]): void {
  const who = cast[Math.floor(chance(place.index + 31) * cast.length)] ?? 'man';
  const frame = walking ? Math.floor(((gone / SIZE / STRIDE.length) % 1) * STRIDE.drawings) : -1;
  pen.save();
  pen.translate(x, y);
  pen.scale(right ? SIZE : -SIZE, SIZE);
  pen.sprite(
    `one of a hundred ${who} ${String(inside)} ${String(frame)}`,
    { left: -26, top: -68, width: 52, height: 72 },
    SIZE,
    (sheet) =>
      drawPerson(sheet, {
        look: who,
        is: (state) => (state === (walking ? 'walking' : 'standing') ? 1 : 0),
        time: 0,
        travelled: (Math.max(0, frame) / STRIDE.drawings) * STRIDE.length,
        seed: 0,
        tones: inside ? INSIDE : OUTSIDE,
      }),
  );
  pen.restore();
}

function drawPaper(pen: Pen, above: number): void {
  paintAcross(pen, PAPER, -above, above);
  cuts(
    pen,
    '#DDCDA2',
    Array.from({ length: 170 }, (_, index): Gouge => [
      chance(index) * 430 - 20,
      -above + chance(index + 500) * above,
      10 + chance(index + 9) * 26,
      0.8,
      (chance(index + 3) - 0.5) * 0.1,
    ]),
  );
}

/** The number of the side that the reader is nearer to, where the title of a cover stands until it has gone; on the way between them there is none, because none would be true. */
function drawNumber(pen: Pen, { from, to, share }: Share['part'], titled: number): void {
  const alpha = (1 - titled) * (from === to ? 1 : 1 - clamp(Math.min(share, 1 - share) * 7));
  if (alpha <= 0.01) return;
  pen.save();
  pen.fade(alpha);
  pen.text(`${String(share < 0.5 ? from : to)}%`, 18, -298, {
    size: 60,
    colour: INK,
    align: 'left',
    face: 'display',
  });
  pen.restore();
}

/**
 * A hundred people, some of them inside: in a walled town, or in the light. The reader may move the share, and they walk. They wear
 * the clothes of the year, and there are a hundred of them in every year: in antiquity too, in robes and plain gowns. Under the title of a
 * cover they are smaller, as a sketch is.
 */
export function drawShare(
  pen: Pen,
  { part, inside, alpha }: Share,
  view: FrameView,
  frame: When & Pick<SceneFrame, 'titled'>,
): void {
  const { above, time } = view;
  const { titled } = frame;
  const size = mix(1, sizeOnCover(HEIGHT), titled) * sizeUnderTitle(titled, view);
  const cast = castOfYear(MEMBERS, frame);
  const walked = ease(0, 1, part.share);
  const from = reachOf(part.from);
  const to = reachOf(part.to);
  const rx = mix(from.rx, to.rx, walked);
  const town = { rx, ry: mix(from.ry, to.ry, walked), grown: clamp((rx - 94) / 70), time };
  const inTheMiddle = (draw: () => void): void => {
    pen.save();
    pen.translate(MIDDLE.x, MIDDLE.y);
    draw();
    pen.restore();
  };

  const people = placesFor(part.from, part.to)
    .map((place) => standingOf(place, part))
    .sort((one, other) => one.y - other.y);
  const before = ({ x, y }: Standing): boolean =>
    y > MIDDLE.y + Math.sqrt(Math.max(0, 1 - ((x - MIDDLE.x) / town.rx) ** 2)) * town.ry;

  pen.save();
  pen.fade(alpha);
  drawPaper(pen, above);
  drawNumber(pen, part, titled);
  pen.save();
  pen.translate((STAGE_WIDTH / 2) * (1 - size), 0);
  pen.scale(size);
  inTheMiddle(() => {
    if (inside === 'town') return drawTownBehind(pen, town);
    pen.glow(0, 0, town.rx * 1.5, YELLOW_RGB, 0.4);
    drawLight(pen, town.rx, town.ry);
  });
  for (const one of people) if (!before(one)) drawOne(pen, one, cast);
  if (inside === 'town') inTheMiddle(() => drawTownBefore(pen, town));
  for (const one of people) if (before(one)) drawOne(pen, one, cast);
  pen.restore();
  drawTitlePaper(pen, PAPER, titled, view);
  pen.restore();
}
