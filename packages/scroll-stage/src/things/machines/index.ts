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
import { drawPumping } from './pumping-engine.js';
import { drawPumpingModel } from './pumping-model.js';
import { steamEngine } from './steam-engine.js';

/** The engine of the mills, with its flywheel, or the older one that only pumps. */
const beamEngine: DrawThing = (pen, look) =>
  look.look === 'pumping'
    ? drawPumping(pen, look, { working: look.is('working'), broken: 0, house: 'brick' })
    : steamEngine(pen, look);

const smallEngine: DrawThing = (pen, look) =>
  look.look === 'beam' ? drawPumpingModel(pen, look) : modelEngine(pen, look);

/** The drawings of the machines, by their names in the catalogue. */
export const MACHINE_ART = {
  'steam-engine': beamEngine,
  'sewing-machine': sewingMachine,
  kettle,
  waterwheel,
  pump,
  crane,
  press,
  loom,
  'model-engine': smallEngine,
} satisfies Partial<Record<ThingName, DrawThing>>;
