import type { DrawThing } from '../look.js';
import { drawPerson } from './draw-person.js';

export { drawPerson, type Person } from './draw-person.js';

export const person: DrawThing = (pen, look) =>
  drawPerson(pen, {
    look: look.look,
    is: look.is,
    time: look.time,
    travelled: look.travelled,
    seed: look.seed,
    tones: look.tones,
  });
