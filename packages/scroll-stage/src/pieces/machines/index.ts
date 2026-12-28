import { drawCoil } from './coil.js';
import { drawPiston } from './piston.js';
import { drawRod } from './rod.js';
import { drawBlock, drawPlate } from './slab.js';
import { drawTube } from './tube.js';
import { drawValve } from './valve.js';

/** The pieces of machines and who draws them. */
export const MACHINE_PIECE_ART = {
  block: drawBlock,
  plate: drawPlate,
  tube: drawTube,
  piston: drawPiston,
  valve: drawValve,
  rod: drawRod,
  coil: drawCoil,
};
