import type { ThingName } from '@knowscroll/scroll-model/stage';
import { coach } from './coach.js';
import { horse } from './horse.js';
import type { DrawThing } from './look.js';
import { person } from './person/index.js';
import { strongbox } from './strongbox.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  coach,
  horse,
  person,
  strongbox,
};
