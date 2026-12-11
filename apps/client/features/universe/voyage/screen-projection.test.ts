import * as THREE from 'three';
import { projectDisc, projectToScreen } from './screen-projection';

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
