import type { DrawThing } from '../look.js';
import { airliner } from './airliner.js';
import { biplane } from './biplane.js';

/** An aeroplane, of canvas or of metal, in the air or on the ground. */
export const plane: DrawThing = (pen, look) => {
  const flying = 1 - look.is('parked');
  pen.save();
  pen.translate(0, Math.sin(look.time * 1.6 + look.seed) * 1.2 * flying);
  if (look.look === 'old') biplane(pen, flying, look);
  else airliner(pen, flying, look);
  pen.restore();
};
