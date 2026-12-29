import { boundsAround, type Bounds } from '../drawing.js';
import type { MapBeat } from '../language.js';
import { cameraOn, headOf } from './camera.js';
import type { Camera, MapSpot } from './frame.js';
import { clamp, STAGE_WIDTH } from './measure.js';

export const MIDDLE_OF_MAP: MapSpot = { x: STAGE_WIDTH / 2, y: -206 };
const WHOLE: Camera = { ...MIDDLE_OF_MAP, zoom: 1 };
const NEAREST = 1.45;
/** The land is painted this far; nobody may see where it ends, above least of all, where a cover shows more of it. */
export const LAND = { left: -80, right: STAGE_WIDTH + 80, top: -620, bottom: 40 };
const SEEN = { aside: STAGE_WIDTH / 2, above: 354, below: 206 };

/** Frames the places that are to be seen, each with its name. Villages and a ring lie all over the land, so they need it whole. */
export function cameraOnPlaces(beat: MapBeat, rooms: readonly Bounds[]): Camera {
  if (rooms.length === 0 || beat.ring !== undefined || (beat.villages ?? 0) > 0) return WHOLE;
  const { x, y, zoom } = cameraOn(boundsAround(rooms), {
    head: headOf(beat.number),
    pivot: MIDDLE_OF_MAP,
    filled: 1,
    least: 1,
    most: NEAREST,
  });
  return {
    x: clamp(x, LAND.left + SEEN.aside / zoom, LAND.right - SEEN.aside / zoom),
    y: clamp(y, LAND.top + SEEN.above / zoom, LAND.bottom - SEEN.below / zoom),
    zoom,
  };
}
