import type { PlacedWords } from '@knowscroll/scroll-model/stage';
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
