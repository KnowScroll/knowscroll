import type { Bounds } from '../drawing.js';
import type { Camera, MapSpot } from './frame.js';
import { clamp, USABLE_WIDTH } from './measure.js';

/** What lies free over the ground: the whole picture, or what a big number leaves. */
const FOOT = -16;
const HEAD = -346;
const HEAD_UNDER_NUMBER = -252;
export const headOf = (number: string | undefined): number => (number === undefined ? HEAD : HEAD_UNDER_NUMBER);

export interface Nearness {
  /** The upper edge of what is free. */
  readonly head: number;
  /** The point of the picture that a camera brings its target to. */
  readonly pivot: MapSpot;
  /** The share of the free picture that is filled. */
  readonly filled: number;
  readonly least: number;
  readonly most: number;
}

/** Brings this part of the scene to the middle of what is free, as near as it can be seen whole. */
export function cameraOn(room: Bounds, { head, pivot, filled, least, most }: Nearness): Camera {
  const across = (USABLE_WIDTH * filled) / Math.max(1, room.right - room.left);
  const down = ((FOOT - head) * filled) / Math.max(1, room.bottom - room.top);
  const zoom = clamp(Math.min(across, down), least, most);
  const x = (room.left + room.right) / 2;
  const inMiddle = (room.top + room.bottom) / 2 - ((FOOT + head) / 2 - pivot.y) / zoom;
  // What is too high to fit goes over the top: its foot, where the names are, stays above the ground.
  const onFoot = room.bottom - (FOOT - pivot.y) / zoom;
  return { x, y: Math.max(inMiddle, onFoot), zoom };
}
