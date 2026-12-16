/**
 * What the screen's chrome leaves of the stage, told by the surface (which measures its header and its bottom stack) to
 * the trial look's stage, which lays the names out and places the camera. In the stage's own points, from its top.
 * Through a context, so `universe-stage.tsx`, between the two, need not carry it.
 */
import { createContext } from 'react';
import type { Box } from './rail-stops';
import type { GlobeRoom } from './voyage-chains';

export { DESKTOP_WIDTH, LABEL_BANDS } from './label-bands';

export interface StageRoom {
  /** Where the header's block ends (its last line, the status and the readout under it); 0 before it is measured. */
  readonly top: number;
  /** Where the bottom stack begins (chips, notes, a card or an open sheet); the stage's height before it is measured. */
  readonly bottom: number;
  /**
   * How much of the stage's bottom the screen always covers, whatever is stacked above it (a phone's tab bar): what stands on
   * the stage's bottom edge and must be reached (the fall's buttons) keeps clear of it. 0 where nothing is there.
   */
  readonly floor?: number;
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

/** What a phone's notch, camera cutout and home indicator take from the stage's edges, in points (the safe-area insets). */
export interface SafeInsets {
  readonly left: number;
  readonly right: number;
}

/**
 * The strips along the stage's sides that a notch or cutout takes (landscape), as boxes no name or tap target may stand in:
 * the sky draws edge to edge, but nothing to be read or pressed sits under them. None where the insets are 0.
 */
export function safeStrips(size: { readonly width: number; readonly height: number }, insets: SafeInsets): Box[] {
  const strips: Box[] = [];
  if (insets.left > 0) strips.push({ x: 0, y: 0, width: insets.left, height: size.height });
  if (insets.right > 0) strips.push({ x: size.width - insets.right, y: 0, width: insets.right, height: size.height });
  return strips;
}
