import { fitLetters } from '@knowscroll/scroll-model/stage';
import { box, cuts, shape, sign, type Gouge } from '../pen/marks.js';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, lightOf, type Pane, windows } from './building/lamps.js';
import type { DrawThing, Look } from './look.js';

const FLOORS = [-206, -169, -132, -95, -58] as const;
/** The left edge of each of the seven rows of windows. */
const BAYS = Array.from({ length: 7 }, (_, bay) => -90.5 + bay * 27.43);
const WIDTH = 16.5;
/** The door takes the place of the window in the middle of the ground floor. */
const DOOR_BAY = 3;

const PANES: readonly Pane[] = FLOORS.flatMap((y, floor) =>
  BAYS.flatMap((x, bay) =>
    floor === 4 && bay === DOOR_BAY ? [] : [{ x, y, width: WIDTH, height: floor === 4 ? 30 : 25 }],
  ),
);

function cornice(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  box(pen, -110, -226, 220, 7, ink, 0.2);
  box(pen, -107, -232, 214, 7, ink, 0.2);
  for (let post = 0; post < 12; post += 1) box(pen, -105 + (post * 208) / 12 + 5, -241, 3, 10, ink, 0.1);
  box(pen, -107, -243, 214, 3, ink, 0.1);
  const teeth: Gouge[] = Array.from({ length: 22 }, (_, tooth) => [-102 + tooth * 9.36, -218, 5, 1.2, Math.PI / 2]);
  cuts(pen, cut, [[-109, -225, 218, 1.2], [-107, -242, 214, 0.7], ...teeth]);
}

/** An Italian palace for cloth: a deep cornice, carved heads over the windows and dressed stone at the corners. */
function walls(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -103, -222, 206, 224, ink, 0.4);
  cornice(pen, tones);
  cuts(
    pen,
    cut,
    FLOORS.slice(0, 4).map((y): Gouge => [-103, y + 31, 206, 0.9]),
  );
  const stones: Gouge[] = [];
  for (let course = 0; course < 34; course += 1) {
    const length = course % 2 === 0 ? 9 : 6;
    stones.push([-102, -210 + course * 6, length, 0.7], [102, -210 + course * 6, -length, 0.7]);
  }
  cuts(pen, mid, stones);
  // Over every second floor the heads of the windows are pointed, over the others round.
  FLOORS.slice(0, 4).forEach((y, floor) => {
    for (const x of BAYS) {
      if (floor % 2 === 1)
        shape(
          pen,
          [
            [x - 3, y - 2],
            [x + WIDTH / 2, y - 7.4],
            [x + WIDTH + 3, y - 2],
          ],
          cut,
          0.2,
        );
      else {
        pen.beginPath();
        pen.arc(x + WIDTH / 2, y - 1, WIDTH / 2 + 2, Math.PI, Math.PI * 2);
        pen.fill(cut);
      }
      box(pen, x - 2.6, y + 25, WIDTH + 5.2, 2.2, cut, 0.1);
    }
  });
}

const CLOTH = (tones: Tones): readonly string[] => [tones.paper, tones.mid, tones.ink, tones.cut];

/** The doorway, and the lengths of cloth shown in the windows beside it. */
function groundFloor(pen: Pen, look: Look): void {
  const { tones } = look;
  const x = BAYS[DOOR_BAY] ?? 0;
  box(pen, x - 3, -38, WIDTH + 6, 40, tones.ink, 0.2);
  const arch = (inset: number, colour: string): void =>
    shape(
      pen,
      [
        [x - 1 + inset, 2],
        [x - 1 + inset, -25 + inset / 2],
        [x + WIDTH / 2, -35 + inset * 1.3],
        [x + WIDTH + 1 - inset, -25 + inset / 2],
        [x + WIDTH + 1 - inset, 2],
      ],
      colour,
      0.2,
    );
  arch(0, tones.cut);
  arch(2, tones.ink);
  const lit = look.is('lit');
  BAYS.forEach((left, bay) => {
    if (bay === DOOR_BAY) return;
    for (let bolt = 0; bolt < 4; bolt += 1) {
      const colour = CLOTH(tones)[(bolt + bay) % 4] ?? tones.ink;
      // Against dull glass only the outline of the cloth is seen.
      pen.save();
      pen.fade(0.35 + 0.65 * clamp(lit));
      box(
        pen,
        left + 1 + (bolt * WIDTH) / 4,
        -52 + chance(bolt + bay * 4) * 9,
        WIDTH / 4 - 1,
        22 - chance(bolt + bay * 4) * 6,
        colour,
        0.2,
      );
      pen.restore();
    }
    box(pen, left - 1, -30, WIDTH + 2, 2.4, tones.ink, 0.1);
  });
}

function nameBand(pen: Pen, words: string, tones: Tones): void {
  if (words === '') return;
  box(pen, -74, -69.5, 148, 11, tones.paper, 0.2);
  sign(pen, words, 0, -60.6, fitLetters(words, 138, 10.4), tones.ink);
}

export const warehouse: DrawThing = (pen, look) => {
  const { tones } = look;
  const area = { left: -114, top: -246, width: 228, height: 250 };
  halo(pen, look, { x: 0, y: -116, radius: 190 });
  pen.sprite(`warehouse ${tones.ink}`, area, look.detail, (sheet) => walls(sheet, tones));
  windows(pen, look, { name: 'warehouse', area, panes: PANES });
  groundFloor(pen, look);
  nameBand(pen, look.sign, tones);
  const lit = look.is('lit');
  if (lit > 0) {
    // The light spills out on the pavement.
    pen.save();
    pen.fade(0.3 * lit);
    pen.haze(-118, -18, 236, 20, lightOf(look).rgb, 1);
    pen.restore();
  }
};
