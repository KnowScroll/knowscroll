import * as THREE from 'three';
import { MAX_PIXEL_RATIO } from '../../space/frame-clock';
import type { Vec3 } from '../../space/camera-rig';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { GROUP_POINTS, groupField } from './group-field';
import {
  ALPHA_DIM,
  ALPHA_FULL,
  FAR_FROM,
  FAR_GONE,
  NEAR_FROM,
  NEAR_FULL,
  POINT_SIZE,
  REFERENCE_DEPTH,
  TURN_RATE,
  createGroupLayer,
  fadeAt,
  turnedPoint,
  type GroupSpec,
  type GroupState,
  type GroupsFrame,
} from './group-layer';

const spaceOf = (pixelRatio = 1): BuiltSpace =>
  ({ scene: new THREE.Scene(), pixelRatio: { value: pixelRatio } }) as unknown as BuiltSpace;
const specs: GroupSpec[] = [
  {
    id: 'science',
    centre: [0, 0, 0],
    radius: 220,
    clusters: [
      { x: 0, z: 0 },
      { x: 0.4, z: 0.1 },
    ],
  },
  { id: 'history', centre: [480, 0, 12], radius: 220, clusters: [{ x: 0, z: 0 }] },
];
const frameOf = (space: BuiltSpace, overrides: Partial<GroupsFrame> = {}): GroupsFrame => ({
  space,
  cameraAt: [0, 40, 200],
  stateOf: () => 'full',
  time: 0,
  reducedMotion: false,
  ...overrides,
});
const pointsOf = (space: BuiltSpace, id: string) =>
  space.scene.getObjectByName(`universe-group:${id}`) as unknown as THREE.Points<
    THREE.BufferGeometry,
    THREE.ShaderMaterial
  >;
const uniform = (space: BuiltSpace, id: string, name: string): number =>
  pointsOf(space, id).material.uniforms[name]!.value as number;
const stateMap =
  (states: Record<string, GroupState>) =>
  (id: string): GroupState =>
    states[id] ?? 'hidden';

describe('the superclusters layer', () => {
  it('builds one Points for each supercluster, with a constant count each, in the scene, and none before the first frame is posed', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    for (const spec of specs) {
      const points = pointsOf(space, spec.id);
      expect(points).toBeDefined();
      expect(points.geometry.getAttribute('position').count).toBe(GROUP_POINTS);
      expect(points.geometry.getAttribute('aRank').count).toBe(GROUP_POINTS);
      expect(points.visible).toBe(false);
    }
    layer.dispose();
  });

  it('puts each at its centre and scales it by its radius', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(pointsOf(space, 'history').position.toArray()).toEqual([480, 0, 12]);
    expect(pointsOf(space, 'history').scale.toArray()).toEqual([220, 220, 220]);
    expect(uniform(space, 'history', 'uRadius')).toBe(220);
    expect(pointsOf(space, 'history').visible).toBe(true);
    layer.dispose();
  });

  it('shows one whole, one dim and one hidden, by state', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space, { stateOf: stateMap({ science: 'full', history: 'dim' }) }));
    expect(uniform(space, 'science', 'uAlpha')).toBe(ALPHA_FULL);
    expect(uniform(space, 'history', 'uAlpha')).toBe(ALPHA_DIM);
    expect(ALPHA_DIM).toBeLessThan(ALPHA_FULL);
    layer.show(frameOf(space, { stateOf: stateMap({ science: 'hidden', history: 'full' }) }));
    expect(pointsOf(space, 'science').visible).toBe(false);
    expect(pointsOf(space, 'history').visible).toBe(true);
    layer.show(frameOf(space, { stateOf: () => 'full', keep: 0 }));
    expect(pointsOf(space, 'science').visible).toBe(false);
    layer.show(frameOf(space, { keep: 0.4 }));
    expect(uniform(space, 'science', 'uKeep')).toBe(0.4);
    layer.hide();
    expect(pointsOf(space, 'science').visible).toBe(false);
    expect(pointsOf(space, 'history').visible).toBe(false);
    layer.dispose();
  });

  it('fades each point by its distance from the camera: gone close in, whole between, thinning out far off', () => {
    expect(NEAR_FROM).toBeLessThan(NEAR_FULL);
    expect(NEAR_FULL).toBeLessThan(FAR_FROM);
    expect(FAR_FROM).toBeLessThan(FAR_GONE);
    expect(fadeAt(NEAR_FROM / 2)).toBe(0);
    expect(fadeAt((NEAR_FROM + NEAR_FULL) / 2)).toBeGreaterThan(0);
    expect(fadeAt((NEAR_FROM + NEAR_FULL) / 2)).toBeLessThan(1);
    expect(fadeAt((NEAR_FULL + FAR_FROM) / 2)).toBe(1);
    expect(fadeAt((FAR_FROM + FAR_GONE) / 2)).toBeGreaterThan(0);
    expect(fadeAt((FAR_FROM + FAR_GONE) / 2)).toBeLessThan(1);
    expect(fadeAt(FAR_GONE * 2)).toBe(0);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    for (const [name, value] of [
      ['uNearFrom', NEAR_FROM],
      ['uNearFull', NEAR_FULL],
      ['uFarFrom', FAR_FROM],
      ['uFarGone', FAR_GONE],
    ] as const)
      expect(uniform(space, 'science', name)).toBe(value);
    layer.dispose();
  });

  it('measures the far fade in the radii the camera stands at its stop, so a phone sees what a desktop does', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    // A phone frames a supercluster from three times as many radii as the layer was made for: the whole scale moves out with it.
    layer.show(frameOf(space, { stopRadii: REFERENCE_DEPTH * 3 }));
    expect(uniform(space, 'science', 'uFarFrom')).toBeCloseTo(FAR_FROM * 3);
    expect(uniform(space, 'science', 'uFarGone')).toBeCloseTo(FAR_GONE * 3);
    // A point's size is its distance in radii, as it was.
    expect(uniform(space, 'science', 'uReferenceDepth')).toBe(REFERENCE_DEPTH);
    // Whole at the stop, and still there twice as far again as the far share starts; gone past three times as far.
    expect(fadeAt(REFERENCE_DEPTH * 3, REFERENCE_DEPTH * 3)).toBe(1);
    expect(fadeAt(FAR_GONE * 3 * 1.01, REFERENCE_DEPTH * 3)).toBe(0);
    // Left out, as before.
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uFarFrom')).toBe(FAR_FROM);
    expect(fadeAt(FAR_GONE * 2)).toBe(0);
    layer.dispose();
  });

  it('draws nothing of a supercluster whose every point is beyond the far share, and draws it again when the camera comes back', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    // The nearest point of `science` is a radius short of the centre's distance; far enough that even that is gone.
    layer.show(frameOf(space, { cameraAt: [0, 0, 220 * (FAR_GONE + 1.01)] }));
    expect(pointsOf(space, 'science').visible).toBe(false);
    layer.show(frameOf(space, { cameraAt: [0, 0, 220 * (FAR_GONE + 0.9)] }));
    expect(pointsOf(space, 'science').visible).toBe(true);
    layer.dispose();
  });

  it('turns the strands and haze slowly, never the Points itself, and holds everything still under reduced motion', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space, { time: 30 }));
    expect(uniform(space, 'science', 'uTurn')).toBeCloseTo(30 * TURN_RATE, 10);
    layer.show(frameOf(space, { time: 60 }));
    expect(uniform(space, 'science', 'uTurn')).toBeCloseTo(60 * TURN_RATE, 10);
    // The turn is in the shader, per point: the Points stays where the layout put it.
    expect(pointsOf(space, 'science').rotation.y).toBe(0);
    expect(pointsOf(space, 'science').position.toArray()).toEqual([0, 0, 0]);
    layer.show(frameOf(space, { time: 60, reducedMotion: true }));
    expect(uniform(space, 'science', 'uTurn')).toBe(0);
    expect(TURN_RATE).toBeLessThan(0.05);
    expect(pointsOf(space, 'science').geometry.getAttribute('aTurns').count).toBe(GROUP_POINTS);
    layer.dispose();
  });

  it('never moves a thread’s end off its cluster’s place, at any time, and does move a strand’s point', () => {
    const places = specs[0]!.clusters;
    const field = groupField('science', places);
    const [strands, threads, centre, knots] = field.parts;
    const at = (index: number): Vec3 => [
      field.positions[index * 3]!,
      field.positions[index * 3 + 1]!,
      field.positions[index * 3 + 2]!,
    ];
    for (const time of [0, 1, 37, 600, 86_400]) {
      const angle = time * TURN_RATE;
      field.threadEnds.forEach((end, index) => {
        expect(turnedPoint(end, 0, angle)).toEqual(end);
        expect(places[index]).toEqual({ x: end[0], z: end[2] });
      });
      // Every point of a thread, the central knot and a cluster's knot stays exactly where it was.
      for (let index = strands; index < strands + threads + centre + knots; index += 1)
        expect(turnedPoint(at(index), field.turns[index]!, angle)).toEqual(at(index));
    }
    // A strand's point, and a haze point, move by the angle, about the vertical axis, never off it.
    const moved = turnedPoint(at(0), field.turns[0]!, Math.PI / 2);
    expect(Math.hypot(moved[0] - at(0)[0], moved[2] - at(0)[2])).toBeGreaterThan(0.01);
    expect(moved[1]).toBe(at(0)[1]);
    expect(Math.hypot(moved[0], moved[2])).toBeCloseTo(Math.hypot(at(0)[0], at(0)[2]), 5);
    expect(field.turns[GROUP_POINTS - 1]).toBe(1);
  });

  it('respects the pixel ratio cap: a point is as wide as the capped ratio, not the display’s', () => {
    const space = spaceOf(3);
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uSize')).toBe(POINT_SIZE * MAX_PIXEL_RATIO);
    const small = spaceOf(1);
    layer.attach(small, specs);
    layer.show(frameOf(small));
    expect(uniform(small, 'science', 'uSize')).toBe(POINT_SIZE);
    layer.dispose();
  });

  it('is moved into a new scene when the driver is attached to one, and keeps its points', () => {
    const first = spaceOf();
    const second = spaceOf();
    const layer = createGroupLayer();
    layer.attach(first, specs);
    const before = pointsOf(first, 'science');
    layer.attach(second, specs);
    expect(pointsOf(first, 'science')).toBeUndefined();
    expect(pointsOf(second, 'science')).toBe(before);
    layer.dispose();
  });

  it('remakes a supercluster whose clusters changed, frees the old one, and drops one no longer named', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    const old = pointsOf(space, 'science');
    const kept = pointsOf(space, 'history');
    const freedOld = jest.spyOn(old.geometry, 'dispose');
    const freedHistory = jest.spyOn(kept.geometry, 'dispose');
    const grown: GroupSpec = { ...specs[0]!, clusters: [...specs[0]!.clusters, { x: -0.3, z: 0.3 }] };
    layer.attach(space, [grown, specs[1]!]);
    expect(freedOld).toHaveBeenCalledTimes(1);
    expect(pointsOf(space, 'science')).not.toBe(old);
    expect(pointsOf(space, 'science').geometry.getAttribute('position').count).toBe(GROUP_POINTS);
    // The one that did not change is the same object and is not freed.
    expect(pointsOf(space, 'history')).toBe(kept);
    expect(freedHistory).not.toHaveBeenCalled();
    layer.attach(space, [grown]);
    expect(freedHistory).toHaveBeenCalledTimes(1);
    expect(pointsOf(space, 'history')).toBeUndefined();
    layer.dispose();
  });

  it('starts linking the programs for each, with the points visible only while it asks', () => {
    const space = { ...spaceOf(), camera: new THREE.PerspectiveCamera() } as unknown as BuiltSpace;
    const layer = createGroupLayer();
    layer.attach(space, specs);
    const seen: boolean[] = [];
    const renderer = {
      compileAsync: (object: THREE.Object3D) => {
        seen.push(object.visible);
        return Promise.resolve();
      },
    } as unknown as THREE.WebGLRenderer;
    layer.compile(renderer, space);
    expect(seen).toEqual([true, true]);
    expect(pointsOf(space, 'science').visible).toBe(false);
    layer.dispose();
  });

  it('frees what it holds and takes everything out of the scene when disposed', () => {
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    const points = pointsOf(space, 'science');
    const geometry = jest.spyOn(points.geometry, 'dispose');
    const material = jest.spyOn(points.material, 'dispose');
    layer.dispose();
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
    expect(pointsOf(space, 'science')).toBeUndefined();
    expect(pointsOf(space, 'history')).toBeUndefined();
    // A frame after disposal draws nothing and fails nowhere.
    expect(() => layer.show(frameOf(space))).not.toThrow();
  });
});
