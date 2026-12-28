import { drawCell } from './cell.js';
import { drawGate } from './gate.js';
import { drawSkin } from './skin.js';

/** The pieces of a living body and who draws them. */
export const BODY_PIECE_ART = {
  cell: drawCell,
  skin: drawSkin,
  gate: drawGate,
};
