import type { DrawThing } from '../look.js';
import { modernTrain } from './modern-train.js';
import { steamTrain } from './steam-train.js';

/** A train, of steam or electric, running or at rest. */
export const train: DrawThing = (pen, look) => {
  const going = 1 - look.is('standing');
  // Its wheels turn by the ground it covers, or by the clock where it runs on the spot.
  const run = look.moving > 0 ? look.travelled : look.time * 46 * going;
  if (look.look === 'modern') modernTrain(pen, run / 5.4, going, look);
  else steamTrain(pen, run / 12.6, going, look);
};
