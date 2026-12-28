import type { Pen } from '../../pen/pen.js';
import { halo, windows } from '../building/lamps.js';
import type { DrawThing } from '../look.js';
import { MODERN } from './modern.js';
import { OLD } from './old.js';

const AREA = { left: -154, top: -134, width: 308, height: 138 };

/** The roofs of a town in two rows: the farther one lets the sky through. */
export const town: DrawThing = (pen: Pen, look) => {
  const kind = look.look === 'modern' ? 'modern' : 'old';
  const { back, front, smoke } = kind === 'modern' ? MODERN : OLD;
  const { tones } = look;
  halo(pen, look, { x: 0, y: -40, radius: 170 });
  smoke(pen, look.time);
  for (const [depth, row, strength] of [
    ['back', back, 0.62],
    ['front', front, 1],
  ] as const) {
    const name = `${kind} town ${depth}`;
    pen.save();
    pen.fade(strength);
    pen.sprite(`${name} ${tones.ink}`, AREA, look.detail, (sheet) => row.walls(sheet, tones));
    windows(pen, look, { name, area: AREA, panes: row.panes });
    pen.restore();
  }
};
