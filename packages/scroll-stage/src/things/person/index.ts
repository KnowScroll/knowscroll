import type { DrawThing } from '../look.js';
import { drawPerson } from './draw-person.js';

export { drawPerson } from './draw-person.js';
export { drawFigure } from './figure.js';
export { drawHat } from './hats.js';
export { hatPlace } from './hat-place.js';
export { STANDING } from './poses.js';
export { drawShield } from './shields.js';
export { blend, solve, type Joints, type Pose } from './skeleton.js';
export { wardrobeOf, type Wardrobe } from './wardrobe.js';

export const person: DrawThing = (pen, look) =>
  drawPerson(pen, {
    look: look.look,
    is: look.is,
    time: look.time,
    travelled: look.travelled,
    seed: look.seed,
    tones: look.tones,
  });
