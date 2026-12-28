import { fitLetters } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../../pen/pen.js';

/** The name painted on a boat. The letters shrink until they fit the room it has. */
export function paintName(pen: Pen, words: string, x: number, y: number, room: number, colour: string): void {
  if (words === '') return;
  pen.text(words, x, y, { size: fitLetters(words, room, 9.5), colour, align: 'center', face: 'display' });
}
