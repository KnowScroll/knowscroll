import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { candle } from './candle.js';
import { clock } from './clock.js';
import { lamp } from './lamp.js';

/** Things people use, hold and open. */
export const OBJECT_ART: Partial<Record<ThingName, DrawThing>> = {
  candle,
  clock,
  lamp,
};
