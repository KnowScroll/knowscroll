/**
 * Draws the play at a star (`star-springs.ts`) in the scene: the dragged sun and the planets that trail it, each moved
 * by its offset in the camera's plane at the sun's depth, so it keeps its size on screen and its shape. Everything that
 * reads a body from the scene then reads the moved one: its name and button, the ship's berth, the bend of the sky and
 * the stations standing clear of the system. The camera does not follow: a star's stop looks at the layout's place for
 * the star (`systemFocus`), never at the sun's object.
 *
 * What must stay true: nothing moves for good. Every frame first puts back what the last frame moved, then moves what
 * the play says now, so a play that ends (null) leaves each object exactly where the scene built it.
 */
import * as THREE from 'three';
import type { BuiltSpace } from '../../space/scene/build-scene';
import type { StarPlayFrame } from '../voyage-control';
import type { PlayOffset } from './star-springs';

export interface StarPlayScene {
  /**
   * Moves the sun and the planets of `play` for the camera as it is posed now (call it after the camera is placed);
   * null, or a star this scene does not hold, puts everything back.
   */
  apply(space: BuiltSpace, size: { readonly width: number; readonly height: number }, play: StarPlayFrame | null): void;
}

const HOME: PlayOffset = { x: 0, y: 0 };

export function createStarPlayScene(): StarPlayScene {
  /** What the last frame moved, and where each was built (local position, in a pool of vectors kept between frames). */
  const moved: THREE.Object3D[] = [];
  const bases: THREE.Vector3[] = [];
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const inView = new THREE.Vector3();
  const target = new THREE.Vector3();
  const sunShift = new THREE.Vector3();
  const lane = new THREE.Vector3();

  const putBack = () => {
    moved.forEach((object, index) => object.position.copy(bases[index]!));
    moved.length = 0;
  };
  const remember = (object: THREE.Object3D) => {
    const index = moved.push(object) - 1;
    (bases[index] ??= new THREE.Vector3()).copy(object.position);
  };

  return {
    apply(space, size, play) {
      putBack();
      if (play === null) return;
      const sunAnchor = space.anchors.find((anchor) => anchor.kind === 'system' && anchor.id === play.systemId);
      // The sun hangs in its system's group, with one turning pivot per planet beside it (`buildSystem`).
      const group = sunAnchor?.object.parent ?? null;
      const parent = group?.parent ?? null;
      if (group === null || parent === null) return;

      const camera = space.camera;
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      group.getWorldPosition(centre);
      inView.copy(centre).applyMatrix4(camera.matrixWorldInverse);
      const depth = -inView.z;
      if (depth <= camera.near) return;
      const unitsPerPoint = (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / size.height;
      /** A layout offset as a move in the world: screen y runs down, the camera's up runs up. */
      const worldOf = (offset: PlayOffset, into: THREE.Vector3) =>
        into
          .set(0, 0, 0)
          .addScaledVector(right, offset.x * unitsPerPoint)
          .addScaledVector(up, -offset.y * unitsPerPoint);

      worldOf(play.sun, sunShift);
      remember(group);
      group.position.copy(parent.worldToLocal(target.copy(centre).add(sunShift)));
      group.updateMatrixWorld(true);

      for (const anchor of space.anchors) {
        if (anchor.kind !== 'planet' || anchor.systemId !== play.systemId) continue;
        // A planet the play leaves out is at its own home: it stays, so its lane takes back the sun's move.
        const offset = play.planets.get(anchor.id) ?? HOME;
        const pivot = anchor.object.parent;
        if (pivot === null || pivot === group) continue;
        // The planet's whole lane moves by its own offset less the sun's, so it lags behind (or swings past) its sun.
        remember(pivot);
        group.getWorldPosition(target);
        worldOf(offset, lane).sub(sunShift);
        // The group may be grown or shrunk (a birth): its own frame turns the world move into the pivot's.
        lane.copy(group.worldToLocal(target.add(lane)));
        pivot.position.add(lane);
      }
    },
  };
}
