import type { PieceEntry } from './entry.js';
import { MACHINE_PIECES } from './machines.js';
import { NATURE_PIECES } from './nature.js';

export type { PieceEntry } from './entry.js';

const pieces = { ...MACHINE_PIECES, ...NATURE_PIECES } as const;

/** The name of a ready part for a bench. The drawing package must have a drawing for each. */
export type PieceName = keyof typeof pieces;
export const PIECES: Readonly<Record<PieceName, PieceEntry>> = pieces;
export const PIECE_NAMES = Object.keys(pieces) as readonly PieceName[];
