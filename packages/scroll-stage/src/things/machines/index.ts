import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { steamEngine } from './steam-engine.js';

/** The drawings of the machines, by their names in the catalogue. */
export const MACHINE_ART: Partial<Record<ThingName, DrawThing>> = {
  'steam-engine': steamEngine,
};
