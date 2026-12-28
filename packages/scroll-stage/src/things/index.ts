import type { ThingName } from '@knowscroll/scroll-model/stage';
import { boat } from './boat/index.js';
import type { DrawThing } from './look.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  boat,
};
