/**
 * What the screen's chrome leaves of the stage, told by the surface (which measures its header and its bottom stack) to
 * the trial look's stage, which lays the names out and places the camera. In the stage's own points, from its top.
 * Through a context, so `universe-stage.tsx`, between the two, need not carry it.
 */
import { createContext } from 'react';
import type { GlobeRoom } from './voyage-chains';

export interface StageRoom {
  /** Where the header's block ends (its last line, the status and the readout under it); 0 before it is measured. */
  readonly top: number;
  /** Where the bottom stack begins (chips, notes, a card or an open sheet); the stage's height before it is measured. */
  readonly bottom: number;
  /**
   * The band a planet's globe seen from orbit must keep within, when its caption has to stand higher than its usual
   * place under the globe (the chips leave it too little room); null when the caption stands where it always does.
   */
  readonly globeRoom: GlobeRoom | null;
}

export const StageRoomContext = createContext<StageRoom | null>(null);

/** Names keep this far from the header's and the bottom stack's edges. */
export const ROOM_GAP = 8;

/**
 * The bands of the stage names may not enter: the trial's fixed ones (the prototype's label pass), widened to clear the
 * header and the bottom stack as measured, so a taller header or an open sheet pushes the names away; never narrowed.
 */
export function nameBands(
  fixed: { readonly top: number; readonly bottom: number },
  height: number,
  room: StageRoom | null,
): { readonly top: number; readonly bottom: number } {
  if (room === null) return fixed;
  return {
    top: Math.max(fixed.top, room.top + ROOM_GAP),
    bottom: Math.max(fixed.bottom, height - room.bottom + ROOM_GAP),
  };
}

/**
 * Where names may not sit, as the prototype keeps them (its label pass, `top` and `bot`): clear of the header and of the
 * chips and caption at the bottom. On a desktop (the prototype's `W >= 900`) the bands are narrower.
 */
export const LABEL_BANDS = {
  phone: { top: 150, bottom: 196 },
  desktop: { top: 64, bottom: 46 },
} as const;
export const DESKTOP_WIDTH = 900;
