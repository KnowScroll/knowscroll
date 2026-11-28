import type * as THREE from 'three';
import { SAMPLE_SPACE } from '../space-definition';
import { buildSpace } from './build-scene';
import { BACKGROUND_LAYER } from './sky';

const starsOf = (scene: THREE.Object3D) => {
  const found: THREE.Object3D[] = [];
  scene.traverse((node) => {
    if (node.name.startsWith('star-') || node.name === 'near-motes' || node.name.startsWith('deep-')) found.push(node);
  });
  return found;
};
const frame = {
  weights: [1, 0.5, 0, 0, 0],
  origin: [0, 0, 0] as const,
  velocity: [0, 0, 0] as const,
  trail: 0.05,
  sceneUnits: 1,
  view: { width: 390, height: 844 },
};

describe('the sky of a built space', () => {
  it("is the shipping map's three shells and its motes, all on the default layer, until a view splits it: driving the stars changes nothing", () => {
    const space = buildSpace(SAMPLE_SPACE, 390 / 844, 1);
    const before = starsOf(space.scene).map((node) => `${node.name}:${node.layers.mask}:${String(node.visible)}`);
    expect(before).toEqual(['star-shell:1:true', 'star-shell:1:true', 'star-shell:1:true', 'near-motes:1:true']);
    space.driveStars(frame);
    expect(starsOf(space.scene).map((node) => `${node.name}:${node.layers.mask}:${String(node.visible)}`)).toEqual(
      before,
    );
    // Nothing is on the background layer, so a camera that draws the default layer draws all of it.
    expect(space.camera.layers.test(starsOf(space.scene)[0]!.layers)).toBe(true);
    space.dispose();
  });

  it('has the star boxes, driven, once the view splits it, and no shells', () => {
    const space = buildSpace(SAMPLE_SPACE, 390 / 844, 1);
    space.splitSky();
    space.splitSky();
    const names = starsOf(space.scene).map((node) => node.name);
    expect(names.filter((name) => name === 'star-shell')).toHaveLength(0);
    expect(names.filter((name) => /^star-box-\d$/.test(name))).toHaveLength(5);
    expect(names).toContain('near-motes');
    space.driveStars(frame);
    space.driveStars(frame);
    const visible = starsOf(space.scene)
      .filter((node) => node.visible && node.name.startsWith('star-box'))
      .map((node) => node.name);
    expect(visible).toEqual(['star-box-0-streaks', 'star-box-1-streaks']);
    for (const node of starsOf(space.scene))
      expect(node.layers.mask).toBe(node.name === 'near-motes' ? 1 : 1 << BACKGROUND_LAYER);
    space.dispose();
  });
});
