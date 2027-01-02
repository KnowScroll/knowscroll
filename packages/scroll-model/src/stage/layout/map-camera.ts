import { boundsAround, type Bounds } from '../drawing.js';
import type { MapBeat } from '../language.js';
import { cameraOn, headOf } from './camera.js';
import type { Camera, MapSpot } from './frame.js';
import { clamp, mix, sizeOnCover, STAGE_WIDTH } from './measure.js';

export const MIDDLE_OF_MAP: MapSpot = { x: STAGE_WIDTH / 2, y: -206 };
const WHOLE: Camera = { ...MIDDLE_OF_MAP, zoom: 1 };
const NEAREST = 1.45;
/** Places far from each other are seen from further away, but never from where the land ends in the picture. */
const LEAST = 0.86;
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
    least: LEAST,
    most: NEAREST,
  });
  return {
    x: clamp(x, LAND.left + SEEN.aside / zoom, LAND.right - SEEN.aside / zoom),
    y: clamp(y, LAND.top + SEEN.above / zoom, LAND.bottom - SEEN.below / zoom),
    zoom,
  };
}

/** The furthest away that the camera goes: the land is only so wide. */
const FURTHEST = STAGE_WIDTH / (LAND.right - LAND.left);
/**
 * The camera while the title of a cover stands over the map: so far away that the places end under it. What lies at the lower edge of the picture
 * stays there, so the map grows from the ground up when the title goes.
 */
export function cameraUnderTitle(camera: Camera, rooms: readonly Bounds[], titled: number): Camera {
  if (titled === 0 || rooms.length === 0) return camera;
  return cameraFurther(camera, mix(1, sizeOnCover(highestOf(rooms, camera)), titled));
}
/** How high above the ground the highest of these reaches in the picture. */
export const highestOf = (rooms: readonly Bounds[], { y, zoom }: Camera): number =>
  rooms.length === 0 ? 1 : Math.max(1, -(MIDDLE_OF_MAP.y + (boundsAround(rooms).top - y) * zoom));

/** The camera so much further away, as far as the land reaches. */
export function cameraFurther(camera: Camera, size: number): Camera {
  const zoom = Math.max(FURTHEST, camera.zoom * size);
  return {
    x: clamp(camera.x, LAND.left + SEEN.aside / zoom, LAND.right - SEEN.aside / zoom),
    y: camera.y + MIDDLE_OF_MAP.y * (1 / zoom - 1 / camera.zoom),
    zoom,
  };
}
