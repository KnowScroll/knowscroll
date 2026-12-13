import * as THREE from 'three';
import { MAX_PIXEL_RATIO } from '../../space/frame-clock';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { groupField } from './group-field';
import { strongNameHalo, sceneryShare, SCENERY_ON_PHONE, starsLitShare, STARS_LIT_ON_PHONE } from './cluster-phone';
import {
  ALPHA_DIM,
  ALPHA_FULL,
  DOT_CLUMP,
  DOT_MINE,
  DOT_SCENERY,
  SIZE_MOST,
  FAR_FROM,
  FAR_GONE,
  GLOW_MOST,
  GLOW_PER_RADIUS,
  MOCK_RADIUS_PX,
  NEAR_FROM,
  NEAR_FULL,
  OPEN_GONE_AT,
  OPEN_WHOLE_AT,
  POINT_SIZE,
  REFERENCE_DEPTH,
  THREAD_SHARE,
  WEB_FAR_FROM,
  WEB_FAR_GONE,
  createGroupLayer,
  fadeAt,
  farOf,
  openness,
  stopScaleOf,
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
  ...overrides,
});
const pointsOf = (space: BuiltSpace, id: string) =>
  space.scene.getObjectByName(`universe-group:${id}`) as unknown as THREE.Points<
    THREE.BufferGeometry,
    THREE.ShaderMaterial
  >;
const uniform = (space: BuiltSpace, id: string, name: string): number =>
  pointsOf(space, id).material.uniforms[name]!.value as number;
const countOf = (spec: GroupSpec): number => groupField(spec.id, spec.clusters).count;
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
      for (const attribute of ['position', 'aRank', 'aGlow', 'aMine', 'aSmudge', 'aSlot', 'aThread'])
        expect(points.geometry.getAttribute(attribute).count).toBe(countOf(spec));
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
    // A point is its size at the stop, and wider nearer: the size is measured from the stop's depth too.
    expect(uniform(space, 'science', 'uStopRadii')).toBe(REFERENCE_DEPTH * 3);
    // Whole at the stop, and still there twice as far again as the far share starts; gone past three times as far.
    expect(fadeAt(REFERENCE_DEPTH * 3, REFERENCE_DEPTH * 3)).toBe(1);
    expect(fadeAt(FAR_GONE * 3 * 1.01, REFERENCE_DEPTH * 3)).toBe(0);
    // Left out, as before.
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uFarFrom')).toBe(FAR_FROM);
    expect(fadeAt(FAR_GONE * 2)).toBe(0);
    layer.dispose();
  });

  it('keeps the superclusters seen out to the web stop, where the screen has one, and thins them only past it', () => {
    // Without a web, the far fade is the stop's own.
    expect(farOf(REFERENCE_DEPTH)).toEqual({ from: FAR_FROM, gone: FAR_GONE });
    // A web stop 30 radii out: whole there, thinning past it, gone a little over twice as far.
    const far = farOf(REFERENCE_DEPTH, 30);
    expect(far.from).toBeCloseTo(30 * WEB_FAR_FROM);
    expect(far.gone).toBeCloseTo(30 * WEB_FAR_GONE);
    expect(WEB_FAR_FROM).toBeGreaterThan(1);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    // Seen from the web stop, 30 radii out, the supercluster is drawn: before, it was gone past six.
    layer.show(frameOf(space, { cameraAt: [0, 0, 220 * 30], webRadii: 30 }));
    expect(pointsOf(space, 'science').visible).toBe(true);
    expect(uniform(space, 'science', 'uFarFrom')).toBeCloseTo(30 * WEB_FAR_FROM);
    layer.show(frameOf(space, { cameraAt: [0, 0, 220 * 30] }));
    expect(pointsOf(space, 'science').visible).toBe(false);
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

  it('draws a wide screen’s supercluster as the mock’s seen larger: wider glows and dots, more of the threads’ dots', () => {
    // On the mock's phone, a supercluster at its stop is its own width: scale 1. Never less, on a smaller screen.
    expect(stopScaleOf(MOCK_RADIUS_PX)).toBe(1);
    expect(stopScaleOf(MOCK_RADIUS_PX / 2)).toBe(1);
    expect(stopScaleOf(MOCK_RADIUS_PX * 3)).toBe(3);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uStopScale')).toBe(1);
    expect(uniform(space, 'science', 'uThreadShare')).toBe(THREAD_SHARE);
    layer.show(frameOf(space, { stopScale: 2 }));
    expect(uniform(space, 'science', 'uStopScale')).toBe(2);
    expect(uniform(space, 'science', 'uThreadShare')).toBeCloseTo(THREAD_SHARE * 2);
    // From two and a half times as wide, every dot of the threads is drawn.
    layer.show(frameOf(space, { stopScale: 3.4 }));
    expect(uniform(space, 'science', 'uThreadShare')).toBe(1);
    layer.dispose();
  });

  it('opens the cluster the camera is at in its own supercluster only: whole at its stop, closed from twice as far', () => {
    expect(openness(100, 100)).toBe(1);
    expect(openness(100 * OPEN_WHOLE_AT, 100)).toBe(1);
    expect(openness(100 * OPEN_GONE_AT, 100)).toBe(0);
    expect(openness(100 * 5, 100)).toBe(0);
    const between = openness((100 * (OPEN_WHOLE_AT + OPEN_GONE_AT)) / 2, 100);
    expect(between).toBeGreaterThan(0);
    expect(between).toBeLessThan(1);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uOpen')).toBe(0);
    const closed = uniform(space, 'science', 'uOpenSlot');
    // No point has a slot below -1, so a closed supercluster opens none of its clusters' points.
    expect(closed).toBeLessThan(-1);
    layer.show(frameOf(space, { open: { superclusterId: 'science', slot: 1, openness: 0.7 } }));
    expect(uniform(space, 'science', 'uOpenSlot')).toBe(1);
    expect(uniform(space, 'science', 'uOpen')).toBe(0.7);
    expect(uniform(space, 'history', 'uOpenSlot')).toBe(closed);
    expect(uniform(space, 'history', 'uOpen')).toBe(0);
    layer.dispose();
  });

  it('dims a cluster’s scenery on a phone, not on a tablet, and tells the shader how much', () => {
    expect(sceneryShare(390)).toBe(SCENERY_ON_PHONE);
    expect(sceneryShare(440)).toBe(SCENERY_ON_PHONE);
    expect(sceneryShare(700)).toBe(1);
    expect(sceneryShare(1440)).toBe(1);
    expect(sceneryShare(570)).toBeGreaterThan(SCENERY_ON_PHONE);
    expect(sceneryShare(570)).toBeLessThan(1);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uScenery')).toBe(1);
    layer.show(frameOf(space, { scenery: sceneryShare(390) }));
    expect(uniform(space, 'science', 'uScenery')).toBe(SCENERY_ON_PHONE);
    layer.dispose();
  });

  it('lights a cluster’s stars a little as they stand on a phone, and none on a tablet', () => {
    expect(starsLitShare(390)).toBe(STARS_LIT_ON_PHONE);
    expect(starsLitShare(1024)).toBe(0);
    expect(STARS_LIT_ON_PHONE).toBeLessThan(1);
    expect(strongNameHalo(390)).toBe(true);
    expect(strongNameHalo(1024)).toBe(false);
    // One set of widths for every effect: the halo switches half way between the phone's and the tablet's.
    expect(strongNameHalo(500)).toBe(true);
    expect(strongNameHalo(600)).toBe(false);
    expect(sceneryShare(500)).toBeGreaterThan(SCENERY_ON_PHONE);
    expect(sceneryShare(500)).toBeLessThan(1);
  });

  it('sets a clump’s dots lighter than a thread’s and caps a dot at the mock’s speck: the constants and their uniforms', () => {
    expect(DOT_CLUMP).toBeLessThan(DOT_SCENERY);
    expect(DOT_MINE).toBeGreaterThan(DOT_CLUMP);
    // The mock's largest speck is 2.4 points of radius.
    expect(SIZE_MOST).toBeLessThanOrEqual(4.8);
    const space = spaceOf();
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uDotClump')).toBe(DOT_CLUMP);
    expect(uniform(space, 'science', 'uDotMine')).toBe(DOT_MINE);
    expect(uniform(space, 'science', 'uSizeMost')).toBe(SIZE_MOST);
    layer.dispose();
  });

  it('respects the pixel ratio cap: a point is as wide as the capped ratio, not the display’s', () => {
    const space = spaceOf(3);
    const layer = createGroupLayer();
    layer.attach(space, specs);
    layer.show(frameOf(space));
    expect(uniform(space, 'science', 'uSize')).toBe(POINT_SIZE * MAX_PIXEL_RATIO);
    expect(uniform(space, 'science', 'uGlowScale')).toBe(GLOW_PER_RADIUS * MAX_PIXEL_RATIO);
    expect(uniform(space, 'science', 'uGlowMost')).toBe(GLOW_MOST * MAX_PIXEL_RATIO);
    const small = spaceOf(1);
    layer.attach(small, specs);
    layer.show(frameOf(small));
    expect(uniform(small, 'science', 'uSize')).toBe(POINT_SIZE);
    expect(uniform(small, 'science', 'uGlowScale')).toBe(GLOW_PER_RADIUS);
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
    expect(pointsOf(space, 'science').geometry.getAttribute('position').count).toBe(countOf(grown));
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
