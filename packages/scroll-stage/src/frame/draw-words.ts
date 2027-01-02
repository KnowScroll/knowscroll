import { STAGE_WIDTH, type PlacedWords } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import { PAPER } from '../pen/tones.js';

export function drawWords(pen: Pen, words: PlacedWords | null, colour = PAPER, outline?: string): void {
  if (words === null) return;
  const style = { size: words.size, colour, align: 'center', face: 'display' } as const;
  pen.save();
  pen.fade(words.alpha);
  pen.text(words.text, words.x, words.y, outline === undefined ? style : { ...style, outline });
  pen.restore();
}

/**
 * A number on the wall of a room, with a border in the colour of that wall, so that it reads before shelves and lamps. Number and border
 * are one drawing: they fade as one, and a canvas makes the many copies of the border once and not in every frame.
 */
export function drawNumberOnWall(pen: Pen, words: PlacedWords | null, colour: string, wall: string): void {
  if (words === null) return;
  const { text, x, y, size, alpha } = words;
  pen.save();
  pen.fade(alpha);
  const box = { left: 0, top: y - size, width: STAGE_WIDTH, height: size * 1.5 };
  pen.sprite(`number ${text} ${colour} ${wall}`, box, 1, (sheet) =>
    sheet.text(text, x, y, { size, colour, align: 'center', face: 'display', outline: wall }),
  );
  pen.restore();
}
