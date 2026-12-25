import * as THREE from 'three';
import type { ViewSize } from './voyage-chains';

/** A world point on screen, in layout points from the top left; `behind` is true when it lies past the camera's far plane or its depth is not a number. */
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
  behind: !(ndc.z < 1),
});

/**
 * Where a world point is on screen as `camera` stands now (its matrices must be up to date). Pure: `world` is not changed.
 * The one place a world point becomes a screen point; every on-screen mark the driver reports goes through it.
 */
export const projectToScreen = (world: THREE.Vector3, camera: THREE.Camera, size: ViewSize): ScreenPoint =>
  pointOf(scratch.copy(world).project(camera), size);

/** A world sphere on screen whatever its depth: {@link ScreenDisc}, and whether its centre lies past the camera's far plane. */
export interface ScreenBody extends ScreenDisc {
  readonly behind: boolean;
}

/**
 * A world sphere of `radius` centred at `centre` on screen, with its radius measured along the camera's right axis; unlike
 * {@link projectDisc} it answers for a centre behind the camera too, and says so in `behind`. Pure: `centre` is not changed.
 */
export const projectBody = (
  centre: THREE.Vector3,
  radius: number,
  camera: THREE.Camera,
  size: ViewSize,
): ScreenBody => {
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  edge.copy(centre).addScaledVector(right, radius);
  const at = projectToScreen(centre, camera, size);
  return { x: at.x, y: at.y, radiusPx: Math.abs(projectToScreen(edge, camera, size).x - at.x), behind: at.behind };
};

/** {@link projectBody}, or null when the centre is behind the camera. Pure: `centre` is not changed. */
export const projectDisc = (
  centre: THREE.Vector3,
  radius: number,
  camera: THREE.Camera,
  size: ViewSize,
): ScreenDisc | null => {
  const { behind, ...disc } = projectBody(centre, radius, camera, size);
  return behind ? null : disc;
};

/**
 * Where a screen point is in normalised device coordinates (-1 to 1, y up): the inverse of {@link projectToScreen}'s scaling.
 * A view with no width or height has no scale to undo: every point is taken to be at the middle (0, 0), so nothing is culled
 * for want of a size, as before the anchors shared this module.
 */
export const ndcOfScreen = (
  at: { readonly x: number; readonly y: number },
  size: ViewSize,
): { x: number; y: number } =>
  size.width > 0 && size.height > 0
    ? { x: (at.x / size.width) * 2 - 1, y: 1 - (at.y / size.height) * 2 }
    : { x: 0, y: 0 };
