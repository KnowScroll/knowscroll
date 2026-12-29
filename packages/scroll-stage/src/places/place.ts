import type { Light, SceneFrame } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import type { GroundEdge } from './ground.js';
import type { Palette } from './palette.js';

/** What a place knows while it is drawn. */
export interface PlaceView {
  readonly light: Light;
  readonly palette: Palette;
  readonly sky: SceneFrame['sky'];
  /** How far the reader has moved along the ground. Far things use a small share of it. */
  readonly pan: number;
  readonly time: number;
  /** How much of the picture lies above the ground, in stage units: about 412 while reading, 640 on a cover. */
  readonly above: number;
}

/**
 * The backdrop of a scene: 412 wide, the ground at 0, up is negative. It leaves the middle quiet, because the things of the story stand
 * there, and it never shows people or things that could be taken for part of the story.
 */
export interface PlaceArt {
  /** The sky, the wall or the water behind everything. It does not come closer when the picture does. */
  readonly back: (pen: Pen, view: PlaceView) => void;
  /** What stands far off: hills, roofs, shelves. */
  readonly scenery?: (pen: Pen, view: PlaceView) => void;
  /** What lies before the things: the waves a boat sits in, reeds. Low, so that it covers no more than their feet. */
  readonly front?: (pen: Pen, view: PlaceView) => void;
  /** `none` is for places without a ground, such as space: the picture ends in a plain dark edge. */
  readonly ground: GroundEdge | 'none';
}
