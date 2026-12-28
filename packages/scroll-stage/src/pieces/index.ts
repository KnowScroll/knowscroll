import type { PieceName } from '@knowscroll/scroll-model/stage';
import type { DrawPiece } from './look.js';
import { MACHINE_PIECE_ART } from './machines/index.js';
import { NATURE_PIECE_ART } from './nature/index.js';

/** Every ready part of a bench and who draws it. */
export const PIECE_ART: Readonly<Partial<Record<PieceName, DrawPiece>>> = { ...MACHINE_PIECE_ART, ...NATURE_PIECE_ART };
