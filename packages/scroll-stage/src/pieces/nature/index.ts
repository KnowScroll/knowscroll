import { BODY_PIECE_ART } from '../body/index.js';
import { drawBits } from './bits.js';
import { drawFlame } from './flame.js';
import { drawSteam } from './steam.js';
import { drawStream } from './stream.js';
import { drawWater } from './water.js';

/** The pieces of nature and of the body, and who draws them. */
export const NATURE_PIECE_ART = {
  water: drawWater,
  steam: drawSteam,
  flame: drawFlame,
  bits: drawBits,
  stream: drawStream,
  ...BODY_PIECE_ART,
};
