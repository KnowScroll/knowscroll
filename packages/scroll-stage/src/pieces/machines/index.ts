import { drawBobbin } from './bobbin.js';
import { drawCloth } from './cloth.js';
import { drawCog } from './cog.js';
import { drawCoil } from './coil.js';
import { drawHook } from './hook.js';
import { drawNeedle } from './needle.js';
import { drawPiston } from './piston.js';
import { drawRod } from './rod.js';
import { drawBlock, drawPlate } from './slab.js';
import { drawTube } from './tube.js';
import { drawValve } from './valve.js';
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
};
