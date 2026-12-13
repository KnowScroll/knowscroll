import * as THREE from 'three';
import type { PaintCache } from './context';
import { buildSpace } from './build-scene';
import { scaleDefinition } from './scale-fixture';

const painted: PaintCache = new Map();
const phone = 390 / 844;

describe('lighting a place of the scene', () => {
  const space = buildSpace(scaleDefinition(3, 2), phone, 1, painted);
  const system = space.anchors.find((anchor) => anchor.kind === 'system')!;
  const planet = space.anchors.find((anchor) => anchor.kind === 'planet')!;
  const glowOf = (sun: THREE.Object3D) =>
    sun.children.filter((child) => (child as THREE.Sprite).isSprite) as THREE.Sprite[];
  const haloOf = (body: THREE.Object3D) =>
    body.children.filter((child) => (child as THREE.Sprite).isSprite) as THREE.Sprite[];
  afterAll(() => space.dispose());

  it('swells and brightens a star’s two glows, and puts them back', () => {
    const [bloom, inner] = glowOf(system.object) as [THREE.Sprite, THREE.Sprite];
    const was = { bloom: bloom.material.opacity, inner: inner.material.opacity, size: bloom.scale.x };
    space.light(system.id, 1);
    expect(bloom.material.opacity).toBeGreaterThan(was.bloom);
    expect(inner.material.opacity).toBeGreaterThan(was.inner);
    expect(inner.material.opacity).toBeLessThanOrEqual(1);
    expect(bloom.scale.x).toBeGreaterThan(was.size);
    space.light(system.id, 0);
    expect(bloom.material.opacity).toBeCloseTo(was.bloom, 9);
    expect(inner.material.opacity).toBeCloseTo(was.inner, 9);
    expect(bloom.scale.x).toBeCloseTo(was.size, 9);
  });

  it('is part way when the share is, so it can ease', () => {
    const [bloom] = glowOf(system.object) as [THREE.Sprite];
    space.light(system.id, 0);
    const none = bloom.scale.x;
    space.light(system.id, 1);
    const full = bloom.scale.x;
    space.light(system.id, 0.5);
    expect(bloom.scale.x).toBeGreaterThan(none);
    expect(bloom.scale.x).toBeLessThan(full);
    space.light(system.id, 0);
  });

  it('puts a soft halo behind a planet, visible only while lit, and leaves its body alone', () => {
    const bodyBefore = planet.object.children.filter((child) => (child as THREE.Mesh).isMesh).length;
    const [halo] = haloOf(planet.object).filter((sprite) => sprite.material.opacity === 0 || !sprite.visible) as [
      THREE.Sprite,
    ];
    expect(halo.visible).toBe(false);
    space.light(planet.id, 1);
    expect(halo.visible).toBe(true);
    expect(halo.material.opacity).toBeGreaterThan(0);
    expect(halo.material.blending).toBe(THREE.AdditiveBlending);
    expect(halo.material.depthWrite).toBe(false);
    space.light(planet.id, 0);
    expect(halo.visible).toBe(false);
    expect(planet.object.children.filter((child) => (child as THREE.Mesh).isMesh).length).toBe(bodyBefore);
  });

  it('does nothing for a place the scene does not hold', () => {
    expect(() => space.light('nobody', 1)).not.toThrow();
  });
});
