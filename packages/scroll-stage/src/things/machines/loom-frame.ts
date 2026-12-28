import { cuts, dot, line, ring } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { INK } from '../../pen/tones.js';
import { piece, type Stuff } from '../kit.js';

/** The wooden frame: two posts on feet, the warp beam above and the cloth beam below. */
export function frame(pen: Pen, stuff: Stuff): void {
  const { cut } = stuff;
  for (const side of [-1, 1]) {
    piece(
      pen,
      [
        [side * 74, -148],
        [side * 84, -148],
        [side * 84, -4],
        [side * 74, -4],
      ],
      stuff,
      0.3,
    );
    piece(
      pen,
      [
        [side * 62, -6],
        [side * 90, -6],
        [side * 90, 0],
        [side * 62, 0],
      ],
      stuff,
      0.3,
    );
    piece(
      pen,
      [
        [side * 74, -34],
        [side * 60, -6],
        [side * 68, -6],
        [side * 76, -22],
      ],
      stuff,
      0.2,
    );
    cuts(pen, cut, [
      [side * 79, -28, 46, 0.6, -Math.PI / 2],
      [side * 78, -92, 40, 0.5, -Math.PI / 2],
    ]);
    for (const y of [-136, -32]) dot(pen, side * 79, y, 3, cut);
  }
  piece(
    pen,
    [
      [-88, -150],
      [88, -150],
      [88, -142],
      [-88, -142],
    ],
    stuff,
    0.3,
  );
}

/** A round beam across the loom with the warp, or the cloth, wound round and round it. */
export function roller(pen: Pen, y: number, radius: number, turn: number, stuff: Stuff): void {
  piece(
    pen,
    [
      [-74, y - radius],
      [74, y - radius],
      [74, y + radius],
      [-74, y + radius],
    ],
    stuff,
    0.2,
  );
  // The turns of thread lie side by side and creep round as the beam turns.
  const lean = ((turn % 4) + 4) % 4;
  for (let x = -68; x <= 62; x += 4)
    line(
      pen,
      [
        [x + lean, y - radius + 1.6],
        [x + lean + 2.4, y + radius - 1.6],
      ],
      stuff.cut,
      0.7,
    );
  for (const side of [-1, 1]) {
    dot(pen, side * 86, y, radius * 0.8, INK);
    ring(pen, side * 86, y, radius * 0.45, 0.8, stuff.cut);
  }
}
