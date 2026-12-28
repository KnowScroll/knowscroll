import { drawBone } from './bone.js';
import { drawCell } from './cell.js';
import { drawGate } from './gate.js';
import { drawGerm } from './germ.js';
import { drawMuscle } from './muscle.js';
import { drawNerveEnd } from './nerve-end.js';
import { drawNerveStart } from './nerve-start.js';
import { drawPocket } from './pocket.js';
import { drawRedCell } from './red-cell.js';
import { drawSkin } from './skin.js';
import { drawStrand } from './strand.js';
import { drawTunnel } from './tunnel.js';

/** The pieces of a living body and who draws them. */
export const BODY_PIECE_ART = {
  cell: drawCell,
  skin: drawSkin,
  gate: drawGate,
  pocket: drawPocket,
  'nerve-end': drawNerveEnd,
  'nerve-start': drawNerveStart,
  germ: drawGerm,
  'red-cell': drawRedCell,
  tunnel: drawTunnel,
  muscle: drawMuscle,
  bone: drawBone,
  strand: drawStrand,
};
