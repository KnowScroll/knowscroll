/**
 * The dust motes among your stars, after the prototype's (`Universe.dc.html`, motes and "stir"): about 150 faint white,
 * pink and violet specks in a thick disc round the place in view, drawn crisp and square as the mock fills them. A
 * finger held on empty sky and then moved stirs them (`dust-motes.ts` moves the numbers; this file only draws them):
 * each speck's swirl is a move in the camera's plane, so it swirls round the finger on screen at any depth, and drifts
 * home when the finger lifts.
 *
 * What must stay true: it is a picture. Nothing in it is named, tapped, counted or stored, and a hidden layer costs a
 * frame nothing (its buffer is touched only while a speck moves or the place it floats round changes).
 */
import * as THREE from 'three';
import { hexToUnit, smooth } from '../../space/paint';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { createMotes, MOTE_COLOURS, resetMotes, stepMotes, type MotePoint, type Motes } from './dust-motes';

/** Where the motes float this frame, and how much of them shows. */
export interface MotesFrame {
  /** The middle of the place in view and the radius of the disc the motes fill, in scene units. */
  readonly centre: readonly [number, number, number];
  readonly radius: number;
  /** 0 to 1: how much of the motes is drawn (they come and go with the camera's distance). */
  readonly share: number;
  /** The camera's distance at the place's own stop: a speck there is drawn its own size, nearer larger. */
  readonly stopDistance: number;
  /** The finger stirring them, in layout points, or null. */
  readonly stir: MotePoint | null;
  readonly reducedMotion: boolean;
  readonly dt: number;
}

export interface MotesLayer {
  /** Builds the motes and puts them in the scene, hidden until a frame shows them, so a scene's compile links them. */
  attach(space: BuiltSpace): void;
  /** Links the motes' shader with the scene's (`renderer.compileAsync`), so the first frame that shows them links nothing. */
  compile(renderer: THREE.WebGLRenderer, space: BuiltSpace): void;
  /** Draws the motes for the camera as it is posed now; null hides them (and puts every speck home). */
  show(space: BuiltSpace, size: { readonly width: number; readonly height: number }, frame: MotesFrame | null): void;
  dispose(): void;
}

/** How tall the disc is, as a share of its radius: the motes float above and below the stars' plane, not on it. */
const THICKNESS = 0.7;
/** A speck's size at the place's stop, in points per unit of its own size (sizes run 0.6 to 1.8). */
const SPECK_SCALE = 2;
/** The prototype's limits on a speck's size on screen, in points. */
const SPECK_SMALLEST = 0.5;
const SPECK_LARGEST = 3.2;
/** How opaque a speck is at most: brighter than the prototype's `0.4`, which stands on a plain sky, not among the star boxes. */
const SPECK_ALPHA = 0.85;
/** Specks nearer the camera than these shares of the stop's distance fade out, so none blots the view close up. */
const NEAR_GONE = 0.04;
const NEAR_WHOLE = 0.14;

const VERTEX = /* glsl */ `
  attribute vec3 aColour;
  attribute float aSize;
  uniform float uScale;
  uniform float uStop;
  uniform float uPixelRatio;
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float depth = max(-view.z, 1e-4);
    float size = clamp(aSize * uScale * uStop / depth, ${SPECK_SMALLEST.toFixed(2)}, ${SPECK_LARGEST.toFixed(2)});
    vColour = aColour;
    vAlpha = smoothstep(0.25, 0.7, size) * smoothstep(${NEAR_GONE.toFixed(2)} * uStop, ${NEAR_WHOLE.toFixed(2)} * uStop, depth);
    gl_PointSize = size * uPixelRatio;
    gl_Position = projectionMatrix * view;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uAlpha;
  varying vec3 vColour;
  varying float vAlpha;
  void main() {
    // A crisp square speck, as the prototype fills its own: no soft edge.
    gl_FragColor = vec4(vColour, uAlpha * vAlpha);
  }
`;

interface Built {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly positions: Float32Array;
  readonly motes: Motes;
}

function build(): Built {
  const motes = createMotes('universe-motes');
  const positions = new Float32Array(motes.count * 3);
  const colours = new Float32Array(motes.count * 3);
  const palette = MOTE_COLOURS.map(hexToUnit);
  for (let index = 0; index < motes.count; index += 1) colours.set(palette[motes.colours[index] ?? 0]!, index * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(motes.sizes, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uScale: { value: SPECK_SCALE },
      uStop: { value: 1 },
      uPixelRatio: { value: 1 },
      uAlpha: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'universe-motes';
  points.frustumCulled = false;
  points.visible = false;
  return { points, positions, motes };
}

export function createMotesLayer(): MotesLayer {
  let built: Built | null = null;
  let inScene: THREE.Scene | null = null;
  let moving = false;
  /** The disc the positions were last written for (its centre and radius): another one writes them all again. */
  const laid = { x: NaN, y: NaN, z: NaN, radius: NaN };
  // What this frame works with, set at the top of `show` and read by the helpers below, so a frame makes no closures.
  let view: THREE.PerspectiveCamera | null = null;
  let disc: MotesFrame | null = null;
  let unitsPerDepth = 0;
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const home = new THREE.Vector3();
  const speck = new THREE.Vector3();
  const inView = new THREE.Vector3();
  /** The one point `screenOf` answers with: `stepMotes` reads it before it asks for the next speck's. */
  const onScreen = { x: 0, y: 0 };
  let screen = { width: 1, height: 1 };

  const takeOut = () => {
    if (built !== null && inScene !== null) inScene.remove(built.points);
    inScene = null;
  };
  const moveInto = (space: BuiltSpace): Built => {
    built ??= build();
    if (inScene !== space.scene) {
      takeOut();
      space.scene.add(built.points);
      inScene = space.scene;
    }
    return built;
  };
  const forget = () => {
    laid.x = NaN;
  };
  /** Where speck `index` floats when at rest, in the world. */
  const homeOf = (motes: Motes, index: number, into: THREE.Vector3) => {
    const { centre, radius } = disc!;
    return into.set(
      centre[0] + (motes.homes[index * 3] ?? 0) * radius,
      centre[1] + (motes.homes[index * 3 + 2] ?? 0) * radius * THICKNESS,
      centre[2] + (motes.homes[index * 3 + 1] ?? 0) * radius,
    );
  };
  /** Where speck `index` is now: home plus its swirl, which is points on screen at its own depth, in the camera's plane. */
  const placeOf = (motes: Motes, index: number, into: THREE.Vector3) => {
    homeOf(motes, index, into);
    const x = motes.offset[index * 2] ?? 0;
    const y = motes.offset[index * 2 + 1] ?? 0;
    if (x === 0 && y === 0) return into;
    speck.copy(into).applyMatrix4(view!.matrixWorldInverse);
    const unitsPerPoint = Math.max(-speck.z, view!.near) * unitsPerDepth;
    return into.addScaledVector(right, x * unitsPerPoint).addScaledVector(up, -y * unitsPerPoint);
  };
  const screenOf = (index: number): MotePoint | null => {
    placeOf(built!.motes, index, inView).project(view!);
    if (inView.z >= 1) return null;
    onScreen.x = (inView.x * 0.5 + 0.5) * screen.width;
    onScreen.y = (-inView.y * 0.5 + 0.5) * screen.height;
    return onScreen;
  };

  return {
    attach(space) {
      moveInto(space);
    },
    compile(renderer, space) {
      if (built === null) return;
      const { points } = built;
      const was = points.visible;
      // `compile` skips what is not visible; what it collects is taken at once, so the points may be hidden again.
      points.visible = true;
      renderer.compileAsync(points, space.camera, space.scene).catch(() => undefined);
      points.visible = was;
    },
    show(space, size, frame) {
      if (frame === null || frame.share <= 0.01) {
        if (built !== null) {
          built.points.visible = false;
          if (moving || !Number.isNaN(laid.x)) resetMotes(built.motes);
        }
        moving = false;
        forget();
        return;
      }
      const { points, positions, motes } = moveInto(space);
      points.visible = true;
      const uniforms = points.material.uniforms;
      uniforms['uAlpha']!.value = SPECK_ALPHA * frame.share;
      uniforms['uStop']!.value = frame.stopDistance;
      uniforms['uPixelRatio']!.value = space.pixelRatio.value;

      view = space.camera;
      disc = frame;
      screen = size;
      view.updateMatrixWorld();
      right.setFromMatrixColumn(view.matrixWorld, 0);
      up.setFromMatrixColumn(view.matrixWorld, 1);
      unitsPerDepth = (2 * Math.tan(THREE.MathUtils.degToRad(view.fov) / 2)) / size.height;

      // Under reduced motion nothing swirls: the specks stay home and no finger stirs them.
      const stir = frame.reducedMotion ? null : frame.stir;
      if (stir !== null || moving) moving = stepMotes(motes, frame.dt, stir, screenOf);
      const [cx, cy, cz] = frame.centre;
      const same = laid.x === cx && laid.y === cy && laid.z === cz && laid.radius === frame.radius;
      if (!moving && same) return;
      if (moving) forget();
      else Object.assign(laid, { x: cx, y: cy, z: cz, radius: frame.radius });
      for (let index = 0; index < motes.count; index += 1) {
        placeOf(motes, index, home);
        positions[index * 3] = home.x;
        positions[index * 3 + 1] = home.y;
        positions[index * 3 + 2] = home.z;
      }
      points.geometry.attributes['position']!.needsUpdate = true;
    },
    dispose() {
      takeOut();
      if (built !== null) {
        built.points.geometry.dispose();
        built.points.material.dispose();
      }
      built = null;
      view = null;
      disc = null;
    },
  };
}

/** How much of the motes shows for a camera `distance` from a place whose stop stands at `stopDistance`: whole from the stop in, gone past four times it (the prototype's `1.6` to `4`). */
export const motesShare = (distance: number, stopDistance: number): number =>
  1 - smooth(1.6 * stopDistance, 4 * stopDistance, distance);
