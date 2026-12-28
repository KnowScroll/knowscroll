import { stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';
import { camp } from './stove-camp.js';
import { iron } from './stove-iron.js';

/** A stove, camping or iron, cold or with its fire going. */
export const stove: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const lit = look.is('lit');
  threadGlow(pen, stuff, 0, -30, 48);
  if (look.look === 'iron') iron(pen, look, stuff, lit);
  else camp(pen, look, stuff, lit);
};
