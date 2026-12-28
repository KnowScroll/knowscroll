import type { ThingName } from '@knowscroll/scroll-model/stage';
import { cart } from './cart.js';
import { coach } from './coach.js';
import { crowd } from './crowd.js';
import { flag } from './flag.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import type { DrawThing } from './look.js';
import { OBJECT_ART } from './objects/index.js';
import { person } from './person/index.js';
import { portrait } from './portrait/index.js';
import { rider } from './rider.js';
import { sheaves } from './sheaves.js';
import { strongbox } from './strongbox.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  ...OBJECT_ART,
  cart,
  coach,
  crowd,
  flag,
  hand,
  horse,
  person,
  portrait,
  rider,
  sheaves,
  strongbox,
};
