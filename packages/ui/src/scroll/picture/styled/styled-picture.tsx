import type { ReactElement } from 'react';
import type { Picture, PictureState } from '@knowscroll/scroll-model';
import type { PictureStyle } from './types';

/**
 * The styled picture engine draws on the web only (like Folio, #740). On native this file stands in: `STYLED_PICTURES` is
 * false, so a caller keeps today's renderer, and the component draws nothing.
 */
export const STYLED_PICTURES = false;

export interface StyledPictureProps {
  readonly picture: Picture;
  readonly style: PictureStyle;
  /** Every state the picture goes through in the document, and the index in it of the state to show. */
  readonly states: readonly PictureState[];
  readonly index: number;
  readonly textScale: number;
  readonly reducedMotion: boolean;
  /** A part a linked phrase was just tapped for: it takes the accent at full strength. */
  readonly pulsing?: string | undefined;
  /** The words that name the image (`describePicture`); the wrapper carries them. */
  readonly alt: string;
  /** The drawing could not be made, or was not good enough: draw with today's renderer instead. */
  readonly onFallback: (reason: string) => void;
  /** Hold the drawing at this position of the list (a fraction runs between two states) instead of following `index`. */
  readonly position?: number | undefined;
  /**
   * The picture takes its own height instead of filling a box: the drawing at the width it is given, with its caption
   * under it (in the page's reading font), at most `most` px tall together (the drawing is scaled down to fit, and not
   * drawn at all if a label would then be too small). Absent, the picture fills the box that holds it and has no caption.
   */
  readonly natural?: { readonly most: number } | undefined;
}

export function StyledPicture(_props: StyledPictureProps): ReactElement | null {
  return null;
}
