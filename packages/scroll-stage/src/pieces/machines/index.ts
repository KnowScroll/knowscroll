import { drawPiston } from './piston.js';
import { drawBlock, drawPlate } from './slab.js';
import { drawTube } from './tube.js';

/** The pieces of machines and who draws them. */
export const MACHINE_PIECE_ART = {
  block: drawBlock,
  plate: drawPlate,
  tube: drawTube,
  piston: drawPiston,
};
