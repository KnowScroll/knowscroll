import * as THREE from 'three';
import { ndcOfScreen, projectBody, projectDisc, projectToScreen } from './screen-projection';

const size = { width: 400, height: 800 };

/** A camera at the origin looking down -z, posed the way the driver poses its own (matrices up to date). */
const camera = () => {
  const view = new THREE.PerspectiveCamera(60, size.width / size.height, 0.1, 1000);
  view.updateMatrixWorld(true);
  return view;
};

describe('projectToScreen', () => {
  it('puts a point straight ahead at the middle of the view', () => {
    const at = projectToScreen(new THREE.Vector3(0, 0, -10), camera(), size);
    expect(at.x).toBeCloseTo(200, 6);
    expect(at.y).toBeCloseTo(400, 6);
    expect(at.behind).toBe(false);
  });

  it('counts x from the left and y from the top', () => {
    const right = projectToScreen(new THREE.Vector3(2, 0, -10), camera(), size);
    const above = projectToScreen(new THREE.Vector3(0, 2, -10), camera(), size);
    expect(right.x).toBeGreaterThan(200);
    expect(above.y).toBeLessThan(400);
  });

  it("is the same as three.js's own projection, scaled to the view", () => {
    const view = camera();
    const world = new THREE.Vector3(3, -1.5, -25);
    const ndc = world.clone().project(view);
    const at = projectToScreen(world, view, size);
    expect(at.x).toBe((ndc.x * 0.5 + 0.5) * size.width);
    expect(at.y).toBe((-ndc.y * 0.5 + 0.5) * size.height);
  });

  it('leaves the point it was given alone', () => {
    const world = new THREE.Vector3(3, -1.5, -25);
    projectToScreen(world, camera(), size);
    expect(world.toArray()).toEqual([3, -1.5, -25]);
  });

  it('says a point past the far plane is behind', () => {
    expect(projectToScreen(new THREE.Vector3(0, 0, -5000), camera(), size).behind).toBe(true);
    expect(projectToScreen(new THREE.Vector3(0, 0, -10), camera(), size).behind).toBe(false);
  });
});

describe('projectDisc', () => {
  it("measures the radius along the camera's right axis, nearer is larger", () => {
    const near = projectDisc(new THREE.Vector3(0, 0, -10), 1, camera(), size);
    const far = projectDisc(new THREE.Vector3(0, 0, -20), 1, camera(), size);
    expect(near).not.toBeNull();
    expect(near!.x).toBeCloseTo(200, 6);
    expect(near!.y).toBeCloseTo(400, 6);
    expect(near!.radiusPx).toBeGreaterThan(far!.radiusPx);
    expect(near!.radiusPx / far!.radiusPx).toBeCloseTo(2, 2);
  });

  it('is the same size when the camera rolls, as its right axis rolls with it', () => {
    const view = camera();
    view.rotation.z = Math.PI / 2;
    view.updateMatrixWorld(true);
    const disc = projectDisc(new THREE.Vector3(0, 0, -10), 1, view, size);
    const level = projectDisc(new THREE.Vector3(0, 0, -10), 1, camera(), size);
    expect(disc!.radiusPx).toBeCloseTo(level!.radiusPx, 6);
  });

  it('is null when the centre is behind the camera', () => {
    expect(projectDisc(new THREE.Vector3(0, 0, -5000), 1, camera(), size)).toBeNull();
  });

  it('leaves the centre it was given alone', () => {
    const centre = new THREE.Vector3(1, 2, -10);
    projectDisc(centre, 1, camera(), size);
    expect(centre.toArray()).toEqual([1, 2, -10]);
  });
});

/** The projection the anchors, the renderer and the sky bend each wrote out by hand before they shared this module. */
const byHand = (centre: THREE.Vector3, radius: number, view: THREE.Camera, box: { width: number; height: number }) => {
  const point = centre.clone();
  const edge = point.clone().addScaledVector(new THREE.Vector3().setFromMatrixColumn(view.matrixWorld, 0), radius);
  point.project(view);
  edge.project(view);
  const x = (point.x * 0.5 + 0.5) * box.width;
  return {
    ndc: { x: point.x, y: point.y },
    x,
    y: (-point.y * 0.5 + 0.5) * box.height,
    radiusPx: Math.abs((edge.x * 0.5 + 0.5) * box.width - x),
    behind: point.z >= 1,
  };
};

type Triple = readonly [number, number, number];

describe('the shared projection against the hand-written one it replaced', () => {
  const boxes = [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
    { width: 320, height: 568 },
  ];
  const posed = (box: { width: number; height: number }, at: Triple, look: Triple, fov: number) => {
    const view = new THREE.PerspectiveCamera(fov, box.width / box.height, 0.1, 2000);
    view.position.set(...at);
    view.lookAt(...look);
    view.updateMatrixWorld(true);
    return view;
  };
  const poses: { at: Triple; look: Triple; fov: number }[] = [
    { at: [0, 0, 0], look: [0, 0, -1], fov: 60 },
    { at: [40, 25, 90], look: [0, 0, 0], fov: 45 },
    { at: [-12, 60, 8], look: [3, -2, -20], fov: 70 },
    { at: [5, 5, 5], look: [-30, 10, -40], fov: 35 },
  ];
  const centres: Triple[] = [
    [0, 0, -30],
    [12, -4, -80],
    [-60, 20, 15],
    [3, 3, 3],
    [200, 0, -400],
    [0, 0, 100],
  ];

  it('gives the same place, radius and depth side to within 0.01 px, and the same device coordinates', () => {
    let compared = 0;
    for (const box of boxes)
      for (const pose of poses) {
        const view = posed(box, pose.at, pose.look, pose.fov);
        for (const centre of centres)
          for (const radius of [0.5, 4]) {
            const world = new THREE.Vector3(...centre);
            const old = byHand(world, radius, view, box);
            const now = projectBody(world, radius, view, box);
            expect(Math.abs(now.x - old.x)).toBeLessThan(0.01);
            expect(Math.abs(now.y - old.y)).toBeLessThan(0.01);
            expect(Math.abs(now.radiusPx - old.radiusPx)).toBeLessThan(0.01);
            expect(now.behind).toBe(old.behind);
            const ndc = ndcOfScreen(now, box);
            expect(Math.abs(ndc.x - old.ndc.x)).toBeLessThan(1e-4);
            expect(Math.abs(ndc.y - old.ndc.y)).toBeLessThan(1e-4);
            expect(projectDisc(world, radius, view, box) === null).toBe(old.behind);
            compared++;
          }
      }
    expect(compared).toBe(boxes.length * poses.length * centres.length * 2);
  });

  it('says a depth that is not a number is behind, and a view with no size has its points at the middle', () => {
    const view = camera();
    expect(projectToScreen(new THREE.Vector3(Number.NaN, 0, -10), view, size).behind).toBe(true);
    expect(projectBody(new THREE.Vector3(Number.NaN, 0, -10), 1, view, size).behind).toBe(true);
    expect(projectDisc(new THREE.Vector3(Number.NaN, 0, -10), 1, view, size)).toBeNull();
    expect(ndcOfScreen({ x: 123, y: 456 }, { width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
    expect(ndcOfScreen({ x: 123, y: 456 }, { width: 0, height: 800 })).toEqual({ x: 0, y: 0 });
    expect(ndcOfScreen({ x: 200, y: 400 }, size)).toEqual({ x: 0, y: 0 });
    expect(ndcOfScreen({ x: 0, y: 0 }, size)).toEqual({ x: -1, y: 1 });
  });

  it('answers for a centre behind the camera, which the disc does not', () => {
    const view = camera();
    const behind = projectBody(new THREE.Vector3(0, 0, 50), 1, view, size);
    expect(behind.behind).toBe(true);
    expect(projectDisc(new THREE.Vector3(0, 0, 50), 1, view, size)).toBeNull();
  });
});
