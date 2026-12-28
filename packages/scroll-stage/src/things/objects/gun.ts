import type { DrawThing } from '../look.js';
import { cannon } from './cannon.js';
import { rifle } from './rifle.js';

/** A gun on a battlefield: a wheeled cannon or a rifle on sandbags, quiet or going off. */
export const gun: DrawThing = (pen, look) => {
  const firing = look.is('firing');
  if (look.look === 'rifle') rifle(pen, look, firing);
  else cannon(pen, look, firing);
};
