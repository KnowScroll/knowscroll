import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { barrel } from './barrel.js';
import { bed } from './bed.js';
import { bell } from './bell.js';
import { book } from './book.js';
import { candle } from './candle.js';
import { chair } from './chair.js';
import { clock } from './clock.js';
import { coins } from './coins.js';
import { crate } from './crate.js';
import { door } from './door.js';
import { key } from './key.js';
import { lamp } from './lamp.js';
import { letter } from './letter.js';
import { paper } from './paper.js';
import { writingPen } from './pen.js';
import { scales } from './scales.js';
import { table } from './table.js';

/** Things people use, hold and open. */
export const OBJECT_ART: Partial<Record<ThingName, DrawThing>> = {
  barrel,
  bed,
  bell,
  book,
  candle,
  chair,
  clock,
  coins,
  crate,
  door,
  key,
  lamp,
  letter,
  paper,
  pen: writingPen,
  scales,
  table,
};
