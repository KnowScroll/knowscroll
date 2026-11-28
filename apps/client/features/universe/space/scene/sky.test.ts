import * as THREE from 'three';
import { createSceneContext } from './build-scene';
import { STAR_BOX_VERTEX, STAR_VERTEX } from './shaders';
import { addSky, BACKGROUND_LAYER, splitSky } from './sky';
import { BOX_COUNT, STARS_PER_BOX } from './star-box-layout';

const skyOf = () => {
  const group = new THREE.Group();
  const { context } = createSceneContext([10, 100], 1);
  addSky(group, 'sky', context, new THREE.Vector3(0, 0, 10));
  return { group, context };
};
const stars = (group: THREE.Object3D) =>
  group.children.filter((child): child is THREE.Points => child instanceof THREE.Points);
const named = (group: THREE.Object3D, prefix: string) =>
  group.children.filter((child) => child.name.startsWith(prefix));

describe('the background stars', () => {
  it('are drawn with everything else, on the default layer, unless a view splits them off: the shipping map keeps its sky', () => {
    const { group } = skyOf();
    // Three shells of fixed stars (1,600, 520 and 140) and the near motes, all drawn as they always were.
    expect(stars(group).map((points) => points.geometry.getAttribute('position').count)).toEqual([1600, 520, 140, 46]);
    for (const points of stars(group)) {
      expect(points.layers.mask).toBe(1);
      expect((points.material as THREE.ShaderMaterial).vertexShader).toBe(STAR_VERTEX);
    }
    expect(named(group, 'star-shell')).toHaveLength(3);
    expect(named(group, 'star-box')).toHaveLength(0);
    expect(group.getObjectByName('deep-field')).toBeUndefined();
  });

  it('are replaced by the five star boxes, on their own layer with the deep field, when split, and split only once', () => {
    const { group, context } = skyOf();
    const boxes = splitSky(group, context);
    expect(splitSky(group, context)).toBe(boxes);
    // The shells go; the near motes float among the bodies and stay with them, as they were.
    expect(named(group, 'star-shell')).toHaveLength(0);
    const motes = group.getObjectByName('near-motes')!;
    expect(motes.layers.mask).toBe(1);
    expect((motes as THREE.Points).geometry.getAttribute('position').count).toBe(46);
    // Five boxes, each a draw of points and a draw of streaks, of 2,400 stars, with the deep field and its smudges.
    expect(named(group, 'star-box')).toHaveLength(2 * BOX_COUNT);
    for (const object of group.children) {
      if (object === motes) continue;
      expect(object.layers.mask).toBe(1 << BACKGROUND_LAYER);
      if (object.name.startsWith('star-box'))
        expect((object as THREE.Mesh).material).toEqual(expect.objectContaining({ vertexShader: STAR_BOX_VERTEX }));
    }
    for (let index = 0; index < BOX_COUNT; index += 1) {
      const dots = group.getObjectByName(`star-box-${index}`) as THREE.Points;
      expect(dots.geometry.getAttribute('position').count).toBe(STARS_PER_BOX);
      const streaks = group.getObjectByName(`star-box-${index}-streaks`) as THREE.Mesh;
      expect((streaks.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(STARS_PER_BOX);
    }
    expect(group.getObjectByName('deep-field')).toBeDefined();
    expect(group.getObjectByName('deep-smudges')).toBeDefined();
  });
});

describe('the star boxes', () => {
  const frame = (weights: number[], trail = 0) => ({
    weights,
    origin: [1, 2, 3] as const,
    velocity: [4, 5, 6] as const,
    trail,
    sceneUnits: 0.0625,
    view: { width: 390, height: 844 },
  });
  const drawn = (group: THREE.Object3D) =>
    group.children.filter((child) => child.name.startsWith('star-box') && child.visible).map((child) => child.name);

  it('draw only the boxes with weight, as points, and as streaks while the camera is fast; the first frame draws both programs', () => {
    const { group, context } = skyOf();
    const boxes = splitSky(group, context);
    // The first frame draws the streak program too, so neither is first compiled in a flight.
    boxes.set(frame([1, 0.4, 0, 0, 0]));
    expect(drawn(group)).toEqual(['star-box-0-streaks', 'star-box-1-streaks']);
    boxes.set(frame([1, 0.4, 0, 0, 0]));
    expect(drawn(group)).toEqual(['star-box-0', 'star-box-1']);
    boxes.set(frame([0, 0.01, 0.5, 0, 0]));
    expect(drawn(group)).toEqual(['star-box-2']);
    boxes.set(frame([1, 0, 0, 0, 0], 0.05));
    expect(drawn(group)).toEqual(['star-box-0-streaks']);
    const material = (group.getObjectByName('star-box-0-streaks') as THREE.Mesh).material as THREE.ShaderMaterial;
    expect(material.uniforms['uTau']!.value).toBe(0.05);
    expect(material.uniforms['uWeight']!.value).toBe(1);
    expect(material.uniforms['uInv']!.value).toBe(0.0625);
    expect((material.uniforms['uCam']!.value as THREE.Vector3).toArray()).toEqual([1, 2, 3]);
    expect((material.uniforms['uVel']!.value as THREE.Vector3).toArray()).toEqual([4, 5, 6]);
    expect((material.uniforms['uView']!.value as THREE.Vector2).toArray()).toEqual([390, 844]);
    // The two ways of drawing a box share the camera's uniforms.
    const points = (group.getObjectByName('star-box-0') as THREE.Points).material as THREE.ShaderMaterial;
    expect(points.uniforms['uCam']).toBe(material.uniforms['uCam']);
    expect(points.defines).toEqual({ STAR_POINT: '' });
  });

  it('make the same stars every time, wherever the sky is built', () => {
    const first = skyOf();
    const second = skyOf();
    splitSky(first.group, first.context);
    splitSky(second.group, second.context);
    const place = (group: THREE.Object3D) =>
      Array.from(
        (group.getObjectByName('star-box-1') as THREE.Points).geometry.getAttribute('position').array.slice(0, 9),
      );
    expect(place(first.group)).toEqual(place(second.group));
    // Inside the box, which is 14,400 on a side.
    for (const value of place(first.group)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(14400);
    }
  });
});
