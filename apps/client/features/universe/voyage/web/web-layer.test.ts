import * as THREE from 'three';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { createWebLayer, GLOW_COLOUR, HALO_CLEAR_FROM, HALO_COLOUR, HALO_FULL_FROM } from './web-layer';

const spaceOf = (): BuiltSpace => ({ scene: new THREE.Scene(), pixelRatio: { value: 1 } }) as unknown as BuiltSpace;
const frame = (space: BuiltSpace, cameraRadii: number) => ({
  space,
  centre: [0, 0, 0] as [number, number, number],
  radius: 90,
  share: 1,
  radiusPx: 168,
  cameraRadii,
  time: 0,
  reducedMotion: true,
});
const rimOf = (space: BuiltSpace): number =>
  (space.scene.getObjectByName('universe-web') as unknown as { children: { material: { opacity: number } }[] })
    .children[0]!.material.opacity;

describe('the web layer’s colours and rim', () => {
  it('reaches the screen as written: the Universe’s renderer outputs linear, as the points’ hex does, so the rim and the glow are no lighter than the web', () => {
    // `Color(r, g, b)` is taken as the working (linear) values and the renderer writes them out unchanged.
    expect([HALO_COLOUR.r, HALO_COLOUR.g, HALO_COLOUR.b].map((value) => Math.round(value * 255))).toEqual([
      255, 214, 176,
    ]);
    expect(GLOW_COLOUR.r).toBeCloseTo(1, 5);
    expect(GLOW_COLOUR.g).toBeCloseTo(228 / 255, 5);
    expect(GLOW_COLOUR.b).toBeCloseTo(172 / 255, 5);
  });

  it('clears the rim at the web’s radius and has it whole from a little outside', () => {
    expect(HALO_CLEAR_FROM).toBe(1);
    expect(HALO_FULL_FROM).toBeGreaterThan(HALO_CLEAR_FROM);
  });

  it('is a veil over the view while the camera is inside the web, so the rim fades out as it passes inside the radius', () => {
    const space = spaceOf();
    const layer = createWebLayer();
    layer.show(frame(space, 3));
    expect(rimOf(space)).toBeCloseTo(1, 5);
    layer.show(frame(space, 1.3));
    expect(rimOf(space)).toBeGreaterThan(0);
    expect(rimOf(space)).toBeLessThan(1);
    layer.show(frame(space, 1));
    expect(rimOf(space)).toBe(0);
    layer.show(frame(space, 0.4));
    expect(rimOf(space)).toBe(0);
    layer.dispose();
  });
});
