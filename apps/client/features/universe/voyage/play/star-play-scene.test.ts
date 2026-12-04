import * as THREE from 'three';
import { buildSpace, type BuiltSpace } from '../../space/scene/build-scene';
import { SAMPLE_SPACE } from '../../space/space-definition';
import type { StarPlayFrame } from '../voyage-control';
import { createStarPlayScene } from './star-play-scene';

const size = { width: 390, height: 844 };
const pose = { position: [0, 16, 12], target: [0, 0, 0], fov: 38 } as const;
const system = SAMPLE_SPACE.systems[0]!;
const [planetOne, planetTwo] = system.planets.map((planet) => planet.id) as [string, string];

/** A built scene at rest, with the camera posed as a star's stop poses it. */
function rig() {
  const space = buildSpace(SAMPLE_SPACE, size.width / size.height, 1);
  space.poseAt(0);
  space.setCamera(pose);
  space.camera.updateMatrixWorld(true);
  return space;
}

const play = (
  sun: { x: number; y: number },
  planets: Record<string, { x: number; y: number }> = {},
  systemId = system.id,
): StarPlayFrame => ({ systemId, sun, planets: new Map(Object.entries(planets)) });

const anchorOf = (space: BuiltSpace, kind: 'system' | 'planet', id: string) =>
  space.anchors.find((anchor) => anchor.kind === kind && anchor.id === id)!;
const worldOf = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
/** Where a world point is on screen, in points (x right, y down). */
const screenOf = (space: BuiltSpace, at: THREE.Vector3) => {
  const point = at.clone().project(space.camera);
  return { x: (point.x * 0.5 + 0.5) * size.width, y: (-point.y * 0.5 + 0.5) * size.height };
};
/** Every object of the scene with its local position, quaternion and scale, in a fixed order. */
const everything = (space: BuiltSpace) => {
  const found: { position: number[]; quaternion: number[]; scale: number[] }[] = [];
  space.scene.traverse((object) =>
    found.push({
      position: object.position.toArray(),
      quaternion: object.quaternion.toArray(),
      scale: object.scale.toArray(),
    }),
  );
  return found;
};

describe('the play at a star, in the scene', () => {
  it('moves the sun along the camera’s right by the offset, so it lands that many points to the right on screen', () => {
    const space = rig();
    const sun = anchorOf(space, 'system', system.id).object;
    const before = screenOf(space, worldOf(sun));
    createStarPlayScene().apply(space, size, play({ x: 40, y: 0 }));
    const after = screenOf(space, worldOf(sun));
    expect(after.x - before.x).toBeCloseTo(40, 0);
    expect(Math.abs(after.x - before.x - 40)).toBeLessThan(1);
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  });

  it('moves the sun down the screen for a positive y, as screen y runs down', () => {
    const space = rig();
    const sun = anchorOf(space, 'system', system.id).object;
    const before = screenOf(space, worldOf(sun));
    createStarPlayScene().apply(space, size, play({ x: 0, y: 25 }));
    const after = screenOf(space, worldOf(sun));
    expect(Math.abs(after.y - before.y - 25)).toBeLessThan(1);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  });

  it('moves each planet by its own offset in the camera’s plane, whatever its sun did', () => {
    const space = rig();
    const one = anchorOf(space, 'planet', planetOne).object;
    const two = anchorOf(space, 'planet', planetTwo).object;
    const beforeOne = worldOf(one);
    const beforeTwo = worldOf(two);
    // The offsets are measured at the sun's depth: so many world units to a point there.
    const depth = -worldOf(anchorOf(space, 'system', system.id).object).applyMatrix4(space.camera.matrixWorldInverse).z;
    const perPoint = (2 * depth * Math.tan(THREE.MathUtils.degToRad(pose.fov) / 2)) / size.height;
    const right = new THREE.Vector3().setFromMatrixColumn(space.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(space.camera.matrixWorld, 1);
    const moveOf = (x: number, y: number) =>
      right
        .clone()
        .multiplyScalar(x * perPoint)
        .addScaledVector(up, -y * perPoint);

    createStarPlayScene().apply(
      space,
      size,
      play({ x: 40, y: 0 }, { [planetOne]: { x: 25, y: -10 }, [planetTwo]: { x: -15, y: 30 } }),
    );

    expect(worldOf(one).sub(beforeOne).distanceTo(moveOf(25, -10))).toBeLessThan(1e-4);
    expect(worldOf(two).sub(beforeTwo).distanceTo(moveOf(-15, 30))).toBeLessThan(1e-4);
  });

  it('lets a planet lag behind its sun: its offset is its own, not the sun’s plus its own', () => {
    const space = rig();
    const one = anchorOf(space, 'planet', planetOne).object;
    const sun = anchorOf(space, 'system', system.id).object;
    const planetBefore = worldOf(one);
    const sunBefore = worldOf(sun);
    // The sun is dragged 40 points; the planet has followed only 10 of them.
    createStarPlayScene().apply(space, size, play({ x: 40, y: 0 }, { [planetOne]: { x: 10, y: 0 } }));
    const planetMoved = worldOf(one).distanceTo(planetBefore);
    const sunMoved = worldOf(sun).distanceTo(sunBefore);
    expect(planetMoved / sunMoved).toBeCloseTo(0.25, 3);
  });

  it('puts every object back exactly where it was built when the play ends', () => {
    const space = rig();
    const built = everything(space);
    const scene = createStarPlayScene();
    scene.apply(
      space,
      size,
      play({ x: 40, y: -12 }, { [planetOne]: { x: 25, y: -10 }, [planetTwo]: { x: -15, y: 30 } }),
    );
    expect(everything(space)).not.toEqual(built);
    scene.apply(space, size, null);
    expect(everything(space)).toEqual(built);
  });

  it('puts back what the last frame moved before it moves what this frame says, so offsets never pile up', () => {
    const space = rig();
    const sun = anchorOf(space, 'system', system.id).object;
    const before = screenOf(space, worldOf(sun));
    const scene = createStarPlayScene();
    for (let frame = 0; frame < 5; frame += 1) scene.apply(space, size, play({ x: 40, y: 0 }));
    const after = screenOf(space, worldOf(sun));
    expect(Math.abs(after.x - before.x - 40)).toBeLessThan(1);
  });

  it('changes nothing for a star the scene does not hold', () => {
    const space = rig();
    const built = everything(space);
    createStarPlayScene().apply(space, size, play({ x: 40, y: 0 }, { [planetOne]: { x: 5, y: 5 } }, 'no-such-star'));
    expect(everything(space)).toEqual(built);
  });

  it('puts back a moved star when the next frame names a star it does not hold', () => {
    const space = rig();
    const built = everything(space);
    const scene = createStarPlayScene();
    scene.apply(space, size, play({ x: 40, y: 0 }));
    scene.apply(space, size, play({ x: 40, y: 0 }, {}, 'no-such-star'));
    expect(everything(space)).toEqual(built);
  });

  it('keeps a planet the play leaves out where it was built while its sun is moved', () => {
    const space = rig();
    const planet = anchorOf(space, 'planet', planetTwo).object;
    const before = screenOf(space, worldOf(planet));
    createStarPlayScene().apply(space, size, play({ x: 40, y: 20 }, { [planetOne]: { x: 40, y: 20 } }));
    const after = screenOf(space, worldOf(planet));
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1);
  });

  it('never touches the camera’s pose', () => {
    const space = rig();
    const position = space.camera.position.clone();
    const quaternion = space.camera.quaternion.clone();
    const scene = createStarPlayScene();
    scene.apply(space, size, play({ x: 80, y: -60 }, { [planetOne]: { x: 25, y: -10 } }));
    expect(space.camera.position.toArray()).toEqual(position.toArray());
    expect(space.camera.quaternion.toArray()).toEqual(quaternion.toArray());
    scene.apply(space, size, null);
    expect(space.camera.position.toArray()).toEqual(position.toArray());
    expect(space.camera.quaternion.toArray()).toEqual(quaternion.toArray());
  });

  it('keeps the sun’s size on screen: it is moved, not scaled', () => {
    const space = rig();
    const sun = anchorOf(space, 'system', system.id).object;
    const group = sun.parent!;
    const scale = group.scale.toArray();
    createStarPlayScene().apply(space, size, play({ x: 40, y: 0 }));
    expect(group.scale.toArray()).toEqual(scale);
  });
});
