import { drawCell } from './cell.js';
import { drawGate } from './gate.js';
import { drawGerm } from './germ.js';
import { drawNerveEnd } from './nerve-end.js';
import { drawNerveStart } from './nerve-start.js';
import { drawPocket } from './pocket.js';
import { drawSkin } from './skin.js';

/** The pieces of a living body and who draws them. */
export const BODY_PIECE_ART = {
  cell: drawCell,
  skin: drawSkin,
  gate: drawGate,
  pocket: drawPocket,
  'nerve-end': drawNerveEnd,
  'nerve-start': drawNerveStart,
  germ: drawGerm,
};
