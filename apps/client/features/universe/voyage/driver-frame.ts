/**
 * One frame as the parts of the camera driver that draw read it (`voyage-driver.ts`): made once in a frame, when the
 * camera is placed, and only read after that. Types only.
 */
import type * as THREE from 'three';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { Flight } from './driver-flight';
import type { ChainPlaces, GalaxyChains, ViewSize } from './voyage-chains';

export interface DriverFrame {
  readonly space: BuiltSpace;
  readonly size: ViewSize;
  /** Scene time and the length of the last frame (at most 0.1), in seconds. */
  readonly t: number;
  readonly dt: number;
  /** What this frame's chains are made from, and the galaxies among them. */
  readonly places: ChainPlaces;
  readonly galaxies: GalaxyChains | undefined;
  /** The flight still under way; null at rest, and in the frame a flight lands in. */
  readonly flight: Flight | null;
  /** Where the camera stands, how far from what it looks at, and its focal length in layout points. */
  readonly cameraPosition: THREE.Vector3;
  readonly distance: number;
  readonly focal: number;
}
