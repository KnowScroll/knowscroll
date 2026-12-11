import * as THREE from 'three';
import type { ViewSize } from './voyage-chains';

/** A world point on screen, in layout points from the top left; `behind` is true when it lies past the camera's far plane. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
  readonly behind: boolean;
}

/** A world sphere on screen: its centre and its half-width in layout points. */
export interface ScreenDisc {
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

const scratch = new THREE.Vector3();
const edge = new THREE.Vector3();
const right = new THREE.Vector3();

const pointOf = (ndc: THREE.Vector3, size: ViewSize): ScreenPoint => ({
  x: (ndc.x * 0.5 + 0.5) * size.width,
  y: (-ndc.y * 0.5 + 0.5) * size.height,
  behind: ndc.z >= 1,
});

/**
 * Where a world point is on screen as `camera` stands now (its matrices must be up to date). Pure: `world` is not changed.
 * The one place a world point becomes a screen point; every on-screen mark the driver reports goes through it.
 */
export const projectToScreen = (world: THREE.Vector3, camera: THREE.Camera, size: ViewSize): ScreenPoint =>
  pointOf(scratch.copy(world).project(camera), size);

/**
 * A world sphere of `radius` centred at `centre` on screen, with its radius measured along the camera's right axis; null
 * when the centre is behind the camera. Pure: `centre` is not changed.
 */
export const projectDisc = (
  centre: THREE.Vector3,
  radius: number,
  camera: THREE.Camera,
  size: ViewSize,
): ScreenDisc | null => {
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  edge.copy(centre).addScaledVector(right, radius);
  const at = projectToScreen(centre, camera, size);
  if (at.behind) return null;
  return { x: at.x, y: at.y, radiusPx: Math.abs(projectToScreen(edge, camera, size).x - at.x) };
};
