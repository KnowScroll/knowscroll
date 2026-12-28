import { drawBobbin } from './bobbin.js';
import { drawBulb } from './bulb.js';
import { drawCloth } from './cloth.js';
import { drawCog } from './cog.js';
import { drawCoil } from './coil.js';
import { drawHairspring } from './hairspring.js';
import { drawHook } from './hook.js';
import { drawKey } from './key.js';
import { drawLens } from './lens.js';
import { drawLever, drawStand } from './lever.js';
import { drawMagnet } from './magnet.js';
import { drawMeter } from './meter.js';
import { drawNeedle } from './needle.js';
import { drawPiston } from './piston.js';
import { drawRod } from './rod.js';
import { drawScrew } from './screw.js';
import { drawBlock, drawPlate } from './slab.js';
import { drawTube } from './tube.js';
import { drawValve } from './valve.js';
import { drawWeight } from './weight.js';
import { drawPulley, drawWheel } from './wheel.js';

/** The pieces of machines and who draws them. */
export const MACHINE_PIECE_ART = {
  block: drawBlock,
  plate: drawPlate,
  tube: drawTube,
  piston: drawPiston,
  valve: drawValve,
  rod: drawRod,
  coil: drawCoil,
  needle: drawNeedle,
  bobbin: drawBobbin,
  cloth: drawCloth,
  hook: drawHook,
  cog: drawCog,
  wheel: drawWheel,
  pulley: drawPulley,
  lever: drawLever,
  stand: drawStand,
  screw: drawScrew,
  weight: drawWeight,
  key: drawKey,
  hairspring: drawHairspring,
  magnet: drawMagnet,
  lens: drawLens,
  bulb: drawBulb,
  meter: drawMeter,
};
