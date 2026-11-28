import * as THREE from 'three';
import { seededRandom } from '../paint';
import type { SceneContext } from './context';
import { STAR_BOX_FRAGMENT, STAR_BOX_VERTEX } from './shaders';
import { BOX_COUNT, BOX_SKIPPED_BELOW, boxSide, STARS_PER_BOX } from './star-box-layout';

/** What a frame of the star boxes needs (`voyage/star-boxes.ts` works it out; this file only draws it). */
export interface StarBoxFrame {
  /** How strongly each box is drawn, nearest box first: 0 draws none of it (and costs nothing). */
  readonly weights: readonly number[];
  /** The camera in the lattice's frame, in mock units (`star-box-layout.ts`), and its velocity, mock units a second, world axes. */
  readonly origin: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
  /** Seconds each star trails behind its place, at the camera's velocity; 0 draws every star as a dot. */
  readonly trail: number;
  /** Scene units one mock unit stands for. */
  readonly sceneUnits: number;
  /** The view's size in layout points: star sizes and streak lengths are measured in them. */
  readonly view: { readonly width: number; readonly height: number };
}

/** The trial look's stars: five boxes of stars wrapped round the camera, each drawn only while it has weight. */
export interface StarBoxes {
  /** Sets the uniforms of the next draw: no star is touched on the CPU. */
  readonly set: (frame: StarBoxFrame) => void;
}

/**
 * Adds the boxes to `group`, all on `layer`, and returns what sets them. The box's stars are made once from a seed, so the
 * sky is the same every time, and their place is worked out in the vertex shader. Each box is drawn one of two ways, from
 * one shader: as point sprites, a vertex a star, while the stars are dots (nearly always), and as instanced quads, four
 * vertices a star, while the camera moves fast and a star is a streak (WebGL draws a line one pixel wide and a point cannot
 * stretch, while a quad does both). The first frame draws the quads too, so neither program is first compiled in a flight.
 */
export function addStarBoxes(group: THREE.Object3D, context: SceneContext, layer: number): StarBoxes {
  const corner = new THREE.BufferGeometry();
  // `position.x` runs along the star's line (0 at its head, 1 at its tail), `y` across it.
  corner.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0]), 3),
  );
  corner.setIndex([0, 2, 1, 1, 2, 3]);
  const view = new THREE.Vector2(1, 1);
  const camera = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const shared = {
    uCam: { value: camera },
    uVel: { value: velocity },
    uTau: { value: 0 },
    uInv: { value: 1 },
    uView: { value: view },
    pr: context.pixelRatio,
  };
  const draw = (
    geometry: THREE.BufferGeometry,
    side: number,
    point: boolean,
    name: string,
  ): THREE.Mesh | THREE.Points => {
    const material = new THREE.ShaderMaterial({
      vertexShader: STAR_BOX_VERTEX,
      fragmentShader: STAR_BOX_FRAGMENT,
      defines: point ? { STAR_POINT: '' } : {},
      blending: THREE.AdditiveBlending,
      transparent: true,
      // A quad's corners wind either way once the line turns about; nothing is lit, so none is a back.
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: { ...shared, uSide: { value: side }, uWeight: { value: 0 } },
    });
    const object = point ? new THREE.Points(geometry, material) : new THREE.Mesh(geometry, material);
    object.name = name;
    object.frustumCulled = false;
    object.visible = false;
    object.layers.set(layer);
    group.add(object);
    return object;
  };
  const boxes = Array.from({ length: BOX_COUNT }, (_, index) => {
    const side = boxSide(index);
    const random = seededRandom(`star-box-${index}`);
    const place = new Float32Array(STARS_PER_BOX * 3);
    const size = new Float32Array(STARS_PER_BOX);
    for (let star = 0; star < STARS_PER_BOX; star += 1) {
      place[star * 3] = random() * side;
      place[star * 3 + 1] = random() * side;
      place[star * 3 + 2] = random() * side;
      const grade = random();
      size[star] = 0.4 + grade * grade * 1.8;
    }
    const dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.BufferAttribute(place, 3));
    dots.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const lines = new THREE.InstancedBufferGeometry();
    lines.index = corner.index;
    lines.setAttribute('position', corner.getAttribute('position'));
    lines.setAttribute('aStar', new THREE.InstancedBufferAttribute(place, 3));
    lines.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
    lines.instanceCount = STARS_PER_BOX;
    return {
      dots: draw(dots, side, true, `star-box-${index}`),
      lines: draw(lines, side, false, `star-box-${index}-streaks`),
    };
  });
  let warm = false;
  return {
    set(frame) {
      camera.set(...frame.origin);
      velocity.set(...frame.velocity);
      shared.uTau.value = frame.trail;
      shared.uInv.value = frame.sceneUnits;
      view.set(Math.max(1, frame.view.width), Math.max(1, frame.view.height));
      const streaking = frame.trail > 0 || !warm;
      warm = true;
      boxes.forEach(({ dots, lines }, index) => {
        const weight = frame.weights[index] ?? 0;
        const drawn = weight >= BOX_SKIPPED_BELOW;
        dots.visible = drawn && !streaking;
        lines.visible = drawn && streaking;
        (dots.material as THREE.ShaderMaterial).uniforms['uWeight']!.value = weight;
        (lines.material as THREE.ShaderMaterial).uniforms['uWeight']!.value = weight;
      });
    },
  };
}
