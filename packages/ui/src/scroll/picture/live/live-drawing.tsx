import type { ReactElement } from 'react';
import type { LivePicture, Picture, PictureState } from '@knowscroll/scroll-model';
import type { PictureStyleId } from '../styled/types';

/**
 * Live code pictures draw on the web only (like Folio and the styled pictures, #740). On native this file stands in:
 * `LIVE_PICTURES` is false, so a caller keeps the picture it had, and the component draws nothing.
 */
export const LIVE_PICTURES = false;

export interface LiveDrawingProps {
  readonly picture: Picture;
  readonly program: LivePicture;
  /** Every state the picture goes through in the document, the one on show, and its place in the list. */
  readonly states: readonly PictureState[];
  readonly stateIndex: number;
  readonly textScale: number;
  readonly reducedMotion: boolean;
  /** The words that name the image (`describePicture`); the wrapper carries them. */
  readonly alt: string;
  /** The most the drawing and its status line may take together, in px. */
  readonly most: number;
  /** The picture style of the Scroll: only the key a figure's plate is remembered under (the program has its own pen). */
  readonly plateStyle: PictureStyleId | undefined;
  /**
   * The frame could not draw it: draw the picture as always. `cause` says whether the program is at fault (it did not start in
   * time, reported an error, floods the page, or carries another pen) or only the room (the box is too small for its labels).
   */
  readonly onFallback: (reason: string, cause: 'program' | 'room') => void;
}

export function LiveDrawing(_props: LiveDrawingProps): ReactElement | null {
  return null;
}
