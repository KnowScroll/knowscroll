import * as THREE from 'three';
import { buildSpace } from '../../space/scene/build-scene';
import { SAMPLE_SPACE, type SpaceDefinition } from '../../space/space-definition';
import type { VoyageGalaxies } from '../voyage-control';
import { galaxyWorldsOf } from './galaxy-data';
import { createGalaxyLayer, type GalaxyLayerFrame } from './galaxy-layer';
import { galaxyDistances, SCALE_A } from './galaxy-stops';

const size = { width: 390, height: 844 };
const base = SAMPLE_SPACE.systems[0]!;
const definition: SpaceDefinition = { ...SAMPLE_SPACE, systems: [base] };
const facets = new Map(
  base.planets.map((planet) => [
    planet.id,
    [
      { objectId: `${planet.id}-f1`, label: 'First facet' },
      { objectId: `${planet.id}-f2`, label: 'Second facet' },
    ],
  ]),
);
const worldsOf = (ids: readonly string[]): VoyageGalaxies => galaxyWorldsOf(ids, definition.systems, facets);
const frame: GalaxyLayerFrame = { t: 3, motion: true, size, focusDistance: 30, share: 1, inside: false, near: null };

/** A scene with the camera `distance` from the galaxy's middle, looking at it from the voyage's 30 degrees. */
function sceneAt(distance: number) {
  const space = buildSpace(definition, size.width / size.height, 1);
  const at = base.position;
  const look = new THREE.Vector3(at.x, 0, at.z);
  const position = look
    .clone()
    .add(new THREE.Vector3(0, Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)).multiplyScalar(distance));
  space.setCamera({ position: [position.x, position.y, position.z], target: [at.x, 0, at.z], fov: 45 });
  space.camera.updateMatrixWorld();
  return space;
}

describe('the galaxy layer', () => {
  it('names the stars of a galaxy and their planets where the camera sees them, and the black hole', () => {
    const layer = createGalaxyLayer();
    const stops = galaxyDistances(SCALE_A, size);
    const space = sceneAt(stops.galaxy);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, frame);
    const anchors = layer.anchors();
    const stars = anchors.filter((anchor) => anchor.kind === 'system');
    expect(stars.map((anchor) => anchor.id)).toEqual(base.planets.map((planet) => planet.id));
    expect(stars.every((anchor) => anchor.systemId === base.id && anchor.visible)).toBe(true);
    // A facet is a planet of its topic's star: it carries the star's id.
    const planets = anchors.filter((anchor) => anchor.kind === 'planet');
    expect(planets).toHaveLength(base.planets.length * 2);
    expect(planets.every((anchor) => base.planets.some((planet) => planet.id === anchor.systemId))).toBe(true);
    for (const anchor of anchors) {
      expect(Number.isFinite(anchor.x)).toBe(true);
      expect(Number.isFinite(anchor.y)).toBe(true);
    }
    const heart = layer.heart(base.id);
    expect(heart).not.toBeNull();
    expect(heart!.name).toBe(`The heart of ${base.name}`);
    expect(layer.heart('another')).toBeNull();
    layer.dispose();
  });

  it('bends the sky with the black hole only once it has size on screen: at the heart, not from afar', () => {
    const layer = createGalaxyLayer();
    const stops = galaxyDistances(SCALE_A, size);
    const near = sceneAt(stops.heart);
    layer.attach(near, worldsOf([base.id]));
    expect(layer.draw(near, frame)).toHaveLength(1);
    const far = sceneAt(stops.cluster * 3);
    layer.attach(far, worldsOf([base.id]));
    expect(layer.draw(far, frame)).toHaveLength(0);
    layer.dispose();
  });

  it('draws a galaxy’s stars only while the camera is near enough for them', () => {
    const layer = createGalaxyLayer();
    const stops = galaxyDistances(SCALE_A, size);
    const space = sceneAt(stops.galaxy * 6);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, frame);
    expect(layer.anchors()).toEqual([]);
    layer.dispose();
  });

  it('keeps what did not change when it is told its galaxies again, builds what did, and frees what went', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(galaxyDistances(SCALE_A, size).galaxy);
    const own = new Set(space.scene.children);
    layer.attach(space, worldsOf([base.id]));
    // What the layer added: the galaxy and nothing of the scene's own.
    const roots = space.scene.children.filter((child) => !own.has(child));
    expect(roots).toHaveLength(1);
    const before = space.scene.children.length;
    layer.attach(space, worldsOf([base.id]));
    expect(space.scene.children).toHaveLength(before);
    expect(space.scene.children.filter((child) => roots.includes(child))).toHaveLength(roots.length);
    // Every texture the galaxy's materials hold goes with it (the stars' planets, suns and glows included).
    const held = new Set<object>();
    for (const root of roots)
      root.traverse((node) => {
        const material = (node as THREE.Mesh).material as THREE.Material | undefined;
        const map = (material as THREE.MeshBasicMaterial | undefined)?.map;
        if (map) held.add(map);
        const uniforms = (material as THREE.ShaderMaterial | undefined)?.uniforms ?? {};
        for (const uniform of Object.values(uniforms)) {
          const value: unknown = uniform.value;
          if (value instanceof THREE.Texture) held.add(value);
        }
      });
    expect(held.size).toBeGreaterThan(4);
    const freed = new Set<object>();
    const dispose = jest.spyOn(THREE.Texture.prototype, 'dispose').mockImplementation(function (this: THREE.Texture) {
      freed.add(this);
    });
    layer.attach(space, null);
    dispose.mockRestore();
    expect([...held].filter((texture) => !freed.has(texture))).toEqual([]);
    expect(space.scene.children.length).toBeLessThan(before);
    layer.draw(space, frame);
    expect(layer.anchors()).toEqual([]);
    expect(layer.heart(base.id)).toBeNull();
    layer.dispose();
  });

  it('moves with the scene it is put into when the driver is attached to a new one', () => {
    const layer = createGalaxyLayer();
    const first = sceneAt(30);
    layer.attach(first, worldsOf([base.id]));
    const second = sceneAt(30);
    layer.attach(second, worldsOf([base.id]));
    expect(second.scene.children.some((child) => child.type === 'Group' && child.children.length > 0)).toBe(true);
    layer.draw(second, frame);
    expect(layer.anchors().length).toBeGreaterThan(0);
    layer.dispose();
  });

  it('shows less of itself as the bodies shrink away toward the web', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(galaxyDistances(SCALE_A, size).galaxy);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, frame);
    const whole = layer.heart(base.id)!.nameShare;
    layer.draw(space, { ...frame, share: 0.25 });
    expect(layer.heart(base.id)!.nameShare).toBeCloseTo(whole * 0.25, 6);
    layer.dispose();
  });

  it('draws the near plane in while the camera is inside a galaxy, close to something small, and gives it back out', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(galaxyDistances(SCALE_A, size).planet);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, { ...frame, inside: true, focusDistance: 0.2 });
    expect(space.camera.near).toBeCloseTo(0.01, 9);
    layer.draw(space, { ...frame, inside: true, focusDistance: 30 });
    expect(space.camera.near).toBe(0.1);
    layer.draw(space, { ...frame, inside: false, focusDistance: 0.2 });
    expect(space.camera.near).toBe(0.1);
    layer.dispose();
  });

  it('leaves the camera alone when the person has no galaxy', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(0.5);
    layer.attach(space, null);
    space.camera.near = 0.3;
    expect(layer.draw(space, { ...frame, inside: true, focusDistance: 0.2 })).toEqual([]);
    expect(space.camera.near).toBe(0.3);
    layer.dispose();
  });

  it('does not pose a galaxy the camera cannot see: behind it, off the screen, or too small to show', () => {
    const layer = createGalaxyLayer();
    const stops = galaxyDistances(SCALE_A, size);
    const space = sceneAt(stops.galaxy);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, frame);
    expect(layer.heart(base.id)).not.toBeNull();
    // Looking the other way, the galaxy is behind the camera.
    const at = base.position;
    space.setCamera({ position: [at.x, 8, at.z + 14], target: [at.x, 8, at.z + 40], fov: 45 });
    space.camera.updateMatrixWorld();
    layer.draw(space, frame);
    expect(layer.heart(base.id)).toBeNull();
    expect(layer.anchors()).toEqual([]);
    // Far away, it is under half a point across.
    const far = sceneAt(1e7);
    layer.attach(far, worldsOf([base.id]));
    layer.draw(far, frame);
    expect(layer.heart(base.id)).toBeNull();
    // And it comes back as the camera does.
    const back = sceneAt(stops.galaxy);
    layer.attach(back, worldsOf([base.id]));
    layer.draw(back, frame);
    expect(layer.heart(base.id)).not.toBeNull();
    layer.dispose();
  });

  it('makes the hole’s lens a black hole’s: its group is its shadow, with the Einstein ring lit', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(galaxyDistances(SCALE_A, size).heart);
    layer.attach(space, worldsOf([base.id]));
    const [lens] = layer.draw(space, frame);
    expect(lens!.ring).toBeGreaterThan(0);
    expect(lens!.einstein / lens!.radius).toBeGreaterThan(1);
    layer.dispose();
  });

  it('lights a star or a planet of a galaxy softly, as the scene lights its own, and ignores any other id', () => {
    const layer = createGalaxyLayer();
    const space = sceneAt(galaxyDistances(SCALE_A, size).galaxy);
    layer.attach(space, worldsOf([base.id]));
    layer.draw(space, frame);
    const topic = base.planets[0]!.id;
    expect(() => {
      layer.light(topic, 1);
      layer.light(`${topic}-f1`, 0.5);
      layer.light('nothing', 1);
      layer.light(topic, 0);
    }).not.toThrow();
    layer.dispose();
  });
});
