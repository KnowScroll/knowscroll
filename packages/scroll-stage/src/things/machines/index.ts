import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { loom } from './loom.js';
import { press } from './press.js';
import { modelEngine } from './model-engine.js';
import { crane } from './crane.js';
import { pump } from './pump.js';
import { waterwheel } from './waterwheel.js';
import { kettle } from './kettle.js';
import { sewingMachine } from './sewing-machine.js';
import { steamEngine } from './steam-engine.js';

/** The drawings of the machines, by their names in the catalogue. */
export const MACHINE_ART = {
  'steam-engine': steamEngine,
  'sewing-machine': sewingMachine,
  kettle,
  waterwheel,
  pump,
  crane,
  press,
  loom,
  'model-engine': modelEngine,
} satisfies Partial<Record<ThingName, DrawThing>>;
