import type { PieceName } from '@knowscroll/scroll-model/stage';
import type { DrawPiece } from './look.js';
import { drawFlame } from './nature/flame.js';
import { drawSteam } from './nature/steam.js';
import { drawWater } from './nature/water.js';
import { drawPiston } from './piston.js';

/** Every ready part of a bench and who draws it. */
export const PIECE_ART: Readonly<Partial<Record<PieceName, DrawPiece>>> = {
  piston: drawPiston,
  water: drawWater,
  steam: drawSteam,
  flame: drawFlame,
};
