import { line, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { alongLonger, pierced } from './metal.js';

/** A screw: the slotted head, then the thread winding down to the point. Lying it points right, standing it points down. */
export const drawScrew: DrawPiece = (pen, look) => {
  const { thread, seed } = look;
  alongLonger(pen, look, (long, short) => {
    const [start, end] = [-long / 2 + RIM, long / 2 - RIM];
    // A screw stays slender: in a squat box it does not swell to fill it.
    const head = Math.max(1.6, Math.min(short / 2 - RIM, long * 0.12));
    const core = head * 0.46;
    const crest = head * 0.64;
    const neck = start + Math.min(long * 0.16, head * 1.3);
    const tip = Math.min(long * 0.16, crest * 2.4);
    const pitch = Math.max(3.4, crest * 0.75);
    const turns = Math.max(1, Math.floor((end - tip - neck - 2) / pitch));
    const step = (end - tip - neck) / turns;
    const side = (way: 1 | -1): readonly Spot[] =>
      Array.from({ length: turns }, (_, turn): readonly Spot[] => {
        const x = neck + turn * step + (way === 1 ? step * 0.4 : 0);
        return [
          [x, way * core],
          [x + step * 0.45, way * crest],
        ];
      }).flat();
    const outline: readonly Spot[] = [
      [neck, -core],
      ...side(-1),
      [end - tip, -core],
      [end, 0],
      [end - tip, core],
      ...[...side(1)].reverse(),
      [neck, core],
    ];
    pierced(pen, outline, [], thread);
    const ink = cutColour(thread);
    // The thread runs slantwise round the shank.
    for (let turn = 0; turn < turns; turn += 1) {
      const x = neck + turn * step;
      line(
        pen,
        [
          [x + step * 0.45, -crest + 1],
          [x + step * 0.85, crest - 1],
        ],
        ink,
        1,
      );
    }
    // A countersunk head, with the slot cut into its flat face.
    const lip = start + (neck - start) * 0.45;
    const slot = Math.min(head * 0.2, 3);
    edged(
      pen,
      [
        [start, -head],
        [lip, -head],
        [neck + 1, -core * 1.1],
        [neck + 1, core * 1.1],
        [lip, head],
        [start, head],
        [start, slot],
        [start + (lip - start) * 0.8, slot],
        [start + (lip - start) * 0.8, -slot],
        [start, -slot],
      ],
      thread,
      seed,
    );
    line(
      pen,
      [
        [lip, -head + 1.6],
        [lip, head - 1.6],
      ],
      ink,
      1,
    );
  });
};
