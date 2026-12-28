import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { blob, cuts, dot, limb, line, shape, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { drawHills, roll, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

interface Trunk {
  readonly x: number;
  readonly width: number;
  /** How far its top stands to the side of its foot, for each unit of height. */
  readonly lean: number;
}

function stand(seed: number, gap: readonly [number, number], width: readonly [number, number]): readonly Trunk[] {
  const next = series(seed);
  const trunks: Trunk[] = [];
  for (let x = 18; x < STRIP - 24; x += gap[0] + next() * (gap[1] - gap[0])) {
    const thick = width[0] + next() * next() * (width[1] - width[0]);
    trunks.push({ x, width: thick, lean: (next() - 0.5) * 0.11 });
  }
  return trunks;
}

const FAR = stand(71, [14, 62], [3, 17]);
const NEAR = stand(5, [110, 230], [17, 30]);

/** Trunks that rise out of the top of the picture, however tall the picture is. */
function trunks(
  pen: Pen,
  stems: readonly Trunk[],
  { pan, above, colour }: { pan: number; above: number; colour: string },
): void {
  roll(pan, (left) => {
    for (const { x, width, lean } of stems) {
      const at = left + x;
      if (at < -60 || at > STAGE_WIDTH + 60) continue;
      const top = at + lean * above;
      shape(
        pen,
        [
          [at - width * 1.1, 4],
          [at - width * 0.54 + lean * 30, -30],
          [top - width * 0.3, -above - 4],
          [top + width * 0.3, -above - 4],
          [at + width * 0.54 + lean * 30, -30],
          [at + width * 1.1, 4],
        ],
        colour,
        0.7,
        Math.round(x),
      );
    }
  });
}

/** Bark and boughs on the nearer trunks. */
function bark(sheet: Pen, { palette }: PlaceView): void {
  const next = series(6);
  for (const { x, width, lean } of NEAR) {
    const marks: Gouge[] = [];
    for (let at = 0; at < 16; at += 1) {
      const up = 8 + next() * 250;
      marks.push([x + lean * up - width * 0.3 + next() * width * 0.55, -up, 8 + next() * 18, 0.8, Math.PI / 2 - lean]);
    }
    cuts(sheet, palette.middleCut, marks);
    const side = next() > 0.5 ? 1 : -1;
    const height = 150 + next() * 80;
    const root = x + lean * height;
    const reach = root + side * (30 + next() * 26);
    limb(sheet, [root, -height], [reach, -height - 34], width * 0.42, 2.4, palette.middle);
    line(
      sheet,
      [
        [(root + reach) / 2, -height - 17],
        [(root + reach) / 2 + side * 3, -height - 40],
      ],
      palette.middle,
      1.8,
    );
  }
}

/** Ferns and brambles along the floor of the wood. */
function undergrowth(sheet: Pen, { palette }: PlaceView): void {
  const next = series(17);
  for (let x = 12; x < STRIP - 16; x += 16 + next() * 30) {
    const height = 9 + next() * 20;
    for (let frond = -2; frond <= 2; frond += 1) {
      const tipX = x + frond * height * 0.42;
      const tipY = -height + Math.abs(frond) * height * 0.24;
      blob(
        sheet,
        [
          [x - 2, 2],
          [(x + tipX) / 2 - 3, tipY * 0.75],
          [tipX, tipY],
          [(x + tipX) / 2 + 3, tipY * 0.5],
          [x + 2, 2],
        ],
        palette.middle,
      );
    }
    cuts(sheet, palette.middleCut, [[x, -2, height * 0.7, 0.6, -Math.PI / 2 + (next() - 0.5)]]);
  }
}

/** The leaves that close overhead. */
function leaves(sheet: Pen, { palette }: PlaceView): void {
  const next = series(29);
  for (let x = 0; x < STRIP; x += 20) {
    // Here and there a whole bough hangs low.
    const low = next() > 0.82;
    const hang = low ? 58 + next() * 26 : 18 + next() * 30;
    // A low bough is thick with leaves all the way down, so that no clump hangs by itself.
    for (let clump = 0; clump < (low ? 18 : 7); clump += 1) {
      const atX = Math.min(STRIP - 14, Math.max(14, x + next() * 26 - 6));
      const depth = low ? next() : next() * next();
      dot(sheet, atX, depth * hang, 8 + next() * 7, palette.middle);
    }
  }
  const marks: Gouge[] = [];
  for (let at = 0; at < 180; at += 1)
    marks.push([next() * (STRIP - 16), next() * 34, 6 + next() * 8, 1, next() * 1.6 - 0.8]);
  cuts(sheet, palette.middleCut, marks);
}

/** Where the light comes down between the trees. */
function shafts(pen: Pen, { pan }: PlaceView, above: number): void {
  pen.save();
  pen.fade(0.2);
  for (let at = 0; at < 3; at += 1) {
    const x = ((((at * 190 + chance(at) * 80 - pan * 0.15) % 570) + 570) % 570) - 60;
    shape(
      pen,
      [
        [x, -above],
        [x + 26, -above],
        [x - 70, 0],
        [x - 124, 0],
      ],
      '#FBF3DD',
      0,
    );
  }
  pen.restore();
}

/** A wood: trunks behind trunks, leaves overhead and ferns below. */
export const forest: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, palette, pan, above } = view;
    drawHills(pen, { height: 34, swing: 16, colour: palette.far, cut: palette.farCut, seed: 3.4 }, pan * 0.1);
    trunks(pen, FAR, { pan: pan * 0.1, above, colour: palette.far });
    if (light === 'day' || light === 'dawn') shafts(pen, view, above);
    trunks(pen, NEAR, { pan: pan * 0.3, above, colour: palette.middle });
    drawStrip(pen, { key: `forest bark ${light}`, top: -270 }, pan * 0.3, (sheet) => bark(sheet, view));
    drawStrip(pen, { key: `forest ferns ${light}`, top: -34 }, pan * 0.5, (sheet) => undergrowth(sheet, view));
    roll(pan * 0.2, (left) => {
      pen.save();
      pen.translate(left, -above);
      pen.sprite(`forest leaves ${light}`, { left: 0, top: -16, width: STRIP + 2, height: 130 }, 1, (sheet) =>
        leaves(sheet, view),
      );
      pen.restore();
    });
  },
  ground: 'grass',
};
