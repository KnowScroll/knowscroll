import { BODY_PIECE_ART } from '../body/index.js';
import { drawBits } from './bits.js';
import { drawCrystal } from './crystal.js';
import { drawFlame } from './flame.js';
import { drawGlobe } from './globe.js';
import { drawGround } from './ground.js';
import { drawLeaf } from './leaf.js';
import { drawLight } from './light.js';
import { drawMoon } from './moon.js';
import { drawPath } from './path.js';
import { drawPush } from './push.js';
import { drawRipples } from './ripples.js';
import { drawSeed } from './seed.js';
import { drawSteam } from './steam.js';
import { drawStream } from './stream.js';
import { drawSun } from './sun.js';
import { drawThorn } from './thorn.js';
import { drawWater } from './water.js';

/** The pieces of nature and of the body, and who draws them. */
export const NATURE_PIECE_ART = {
  water: drawWater,
  steam: drawSteam,
  flame: drawFlame,
  bits: drawBits,
  stream: drawStream,
  push: drawPush,
  globe: drawGlobe,
  moon: drawMoon,
  sun: drawSun,
  path: drawPath,
  light: drawLight,
  ripples: drawRipples,
  ground: drawGround,
  seed: drawSeed,
  leaf: drawLeaf,
  crystal: drawCrystal,
  thorn: drawThorn,
  ...BODY_PIECE_ART,
};
