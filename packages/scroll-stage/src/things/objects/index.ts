import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { book } from './book.js';
import { candle } from './candle.js';
import { clock } from './clock.js';
import { lamp } from './lamp.js';
import { letter } from './letter.js';
import { paper } from './paper.js';
import { writingPen } from './pen.js';

/** Things people use, hold and open. */
export const OBJECT_ART: Partial<Record<ThingName, DrawThing>> = {
  book,
  candle,
  clock,
  lamp,
  letter,
  paper,
  pen: writingPen,
};
