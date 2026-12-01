import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { cappedPixelRatio } from '../../space/frame-clock';
import { smooth } from '../../space/paint';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { groupField, type ClusterPlace, type GroupField } from './group-field';

/**
 * The superclusters in the three.js scene: for each one a single `Points` of its seeded field (`group-field.ts`) in a unit
 * ball, scaled to the supercluster's radius and moved to its centre from the layout, as the web's layer (`web-layer.ts`)
 * does for the web. Only the structure round the stars is drawn here; the stars are the scene's, at their layout places.
 * No raycasting, no buttons and no text: names and taps are named buttons over the canvas.
 *
 * **One `Points` for each supercluster, not one for all.** Each has its own centre it turns about, its own state (shown,
 * dim, hidden: the one you are in is whole and the others are dim), and its own field, which changes when a cluster forms
 * in it; one merged `Points` would be rebuilt whenever any of them changed and could not be dimmed or hidden by parts.
 * The cost is one draw call each for a few thousand points each, which a person's handful of superclusters (the layout is
 * proven for six clusters and a few superclusters) never makes heavy.
 *
 * **The turn** ("everything turns", the mock): the shape's own strands and the haze turn slowly about the supercluster's
 * vertical axis through its centre, `TURN_RATE` radians a second from time 0. The central knot, the cluster threads and
 * the cluster knots do not (`GroupField.turns`, 0 for them): they are tied to the places the stars stand at, so the turn
 * never moves a thread's end off its cluster. The vertex shader turns each point by the angle times its `turns`, which
 * is why the turn is in the shader and not in the `Points`' own rotation. Under reduced motion nothing turns.
 */

/** The turn of the strands and haze, in radians a second: the mock's `t * 0.02` for a supercluster. */
export const TURN_RATE = 0.02;

/**
 * A mirror of the shader's turn: where a point at (`x`, `y`, `z`) with `turns` (0 or 1) is when the structure has turned
 * by `angle` radians about the vertical axis through its centre. A point with `turns` 0 is never moved.
 */
export function turnedPoint(position: Vec3, turns: number, angle: number): Vec3 {
  const turned = angle * turns;
  const [cosine, sine] = [Math.cos(turned), Math.sin(turned)];
  return [position[0] * cosine + position[2] * sine, position[1], -position[0] * sine + position[2] * cosine];
}

/**
 * A point is this many layout points wide when it is {@link REFERENCE_DEPTH} radii from the camera, and its size goes with
 * the distance as a point's does (twice as near is twice as wide), held between {@link SIZE_LEAST} and {@link SIZE_MOST}
 * so a far point does not vanish and a near one does not become a blot.
 */
export const POINT_SIZE = 1.5;
export const REFERENCE_DEPTH = 2;
export const SIZE_LEAST = 0.8;
export const SIZE_MOST = 6;

/**
 * What the camera's distance does to each point, in radii of the supercluster (the distance along the view, as the shader
 * measures it). A point nearer than {@link NEAR_FROM} is gone and whole from {@link NEAR_FULL}, so nothing the camera
 * passes through becomes a veil (the mock's `sstep(cam.D * 0.03, cam.D * 0.2, dz)`); a point farther than {@link FAR_FROM}
 * thins out and is gone at {@link FAR_GONE}, so the structure fades as the camera climbs away to the web, which takes over.
 */
export const NEAR_FROM = 0.02;
export const NEAR_FULL = 0.12;
export const FAR_FROM = 3;
export const FAR_GONE = 6;

/** How much of a point's light shows in a supercluster you are in (`full`) and in one you are not (`dim`). */
export const ALPHA_FULL = 0.85;
export const ALPHA_DIM = 0.3;

/**
 * The constants above hold for a camera that stands {@link REFERENCE_DEPTH} radii of the supercluster from it at its stop,
 * which the layer was made for. A phone frames a supercluster from farther in radii than a desktop does (a narrow screen fits
 * the width), so the driver says how many (`GroupsFrame.stopRadii`) and the far fade is measured in that: whole at the stop,
 * thinning from a half as far again, gone at twice as far again. A point's size still goes with its distance in radii, as a
 * point's does.
 */

/** A mirror of the shader's rule for one point, `depth` radii of the supercluster from the camera: 0 to 1. */
export const fadeAt = (depth: number, stopRadii: number = REFERENCE_DEPTH): number => {
  const scale = stopRadii / REFERENCE_DEPTH;
  return smooth(NEAR_FROM, NEAR_FULL, depth) * (1 - smooth(FAR_FROM * scale, FAR_GONE * scale, depth));
};

/** How a supercluster is shown: whole, dim (one you are not in) or not at all. */
export type GroupState = 'full' | 'dim' | 'hidden';

/** One supercluster to draw, from the layout. */
export interface GroupSpec {
  readonly id: string;
  /** Its centre on the ground, `y` 0 (the layout's `{x, z}`), in scene units. */
  readonly centre: Vec3;
  /** Its radius in scene units (`SUPERCLUSTER_RADIUS`). */
  readonly radius: number;
  /** Where its clusters are, as shares of the radius (`clusterPlacesOf`). */
  readonly clusters: readonly ClusterPlace[];
}

/** What the driver says of each frame. */
export interface GroupsFrame {
  readonly space: BuiltSpace;
  /** Where the camera stands, in scene units. */
  readonly cameraAt: Vec3;
  /** How each supercluster is shown; one not named is hidden. */
  readonly stateOf: (id: string) => GroupState;
  /** The share of the points drawn, 0 to 1, by rank: a far or small supercluster may keep fewer. 1 when left out. */
  readonly keep?: number;
  /** How many radii of a supercluster the camera stands from it at its stop (see {@link fadeAt}); left out, the layer's own. */
  readonly stopRadii?: number;
  /** Scene time, in seconds, for the turn. */
  readonly time: number;
  /** Motion is not welcome: nothing turns. */
  readonly reducedMotion: boolean;
}

export interface GroupLayer {
  /**
   * The driver is attached to `space` (a new scene was built, or the first), and these superclusters are to be drawn:
   * builds the ones it does not have (their points are made here, not mid-flight), remakes one whose clusters changed,
   * drops those no longer named, and moves all into the new scene, so that scene takes the programs before the old one
   * frees them (as the web's does).
   */
  attach(space: BuiltSpace, groups: readonly GroupSpec[]): void;
  /** Starts linking the programs without waiting for the first frame they are drawn in. */
  compile(renderer: THREE.WebGLRenderer, space: BuiltSpace): void;
  /** Poses every supercluster for this frame: its turn, its state and what the camera's distance does to its points. */
  show(frame: GroupsFrame): void;
  /** Takes none of them out of the scene but draws none: this screen is at a stop that shows no supercluster. */
  hide(): void;
  /** Takes them out of the scene and frees what they hold on the GPU. */
  dispose(): void;
}

const VERTEX = /* glsl */ `
  attribute vec3 aColour;
  attribute float aRank;
  attribute float aSize;
  attribute float aTurns;
  uniform float uKeep;
  uniform float uTurn;
  uniform float uRadius;
  uniform float uSize;
  uniform float uReferenceDepth;
  uniform float uSizeLeast;
  uniform float uSizeMost;
  uniform float uNearFrom;
  uniform float uNearFull;
  uniform float uFarFrom;
  uniform float uFarGone;
  varying vec3 vColour;
  varying float vFade;
  void main() {
    // The strands and the haze turn about the vertical axis; what is tied to the stars' places (aTurns 0) stays.
    float angle = uTurn * aTurns;
    vec3 turned = vec3(
      position.x * cos(angle) + position.z * sin(angle),
      position.y,
      -position.x * sin(angle) + position.z * cos(angle)
    );
    vec4 view = modelViewMatrix * vec4(turned, 1.0);
    gl_Position = projectionMatrix * view;
    // How far the point is along the view, in radii of the supercluster.
    float depth = max(-view.z, 0.0001) / uRadius;
    float kept = step(aRank, uKeep);
    vFade = smoothstep(uNearFrom, uNearFull, depth) * (1.0 - smoothstep(uFarFrom, uFarGone, depth)) * kept;
    gl_PointSize = clamp(uSize * aSize * uReferenceDepth / depth, uSizeLeast, uSizeMost) * kept;
    vColour = aColour;
  }
`;
const FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vFade;
  uniform float uAlpha;
  void main() {
    // A soft round dot, so a knot is a glow and not a square.
    float edge = length(gl_PointCoord - vec2(0.5)) * 2.0;
    float soft = 1.0 - smoothstep(0.0, 1.0, edge);
    float alpha = uAlpha * vFade * soft;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColour, alpha);
  }
`;

interface Built {
  /** What the field was made from, to know when a cluster has formed since. */
  readonly key: string;
  readonly spec: GroupSpec;
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly dispose: () => void;
}

const keyOf = (spec: GroupSpec): string =>
  `${spec.id}|${spec.clusters.map((place) => `${place.x.toFixed(5)},${place.z.toFixed(5)}`).join(';')}`;

function build(spec: GroupSpec): Built {
  const field: GroupField = groupField(spec.id, spec.clusters);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(field.positions, 3));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(field.colours, 3));
  geometry.setAttribute('aRank', new THREE.BufferAttribute(field.ranks, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(field.sizes, 1));
  geometry.setAttribute('aTurns', new THREE.BufferAttribute(field.turns, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uKeep: { value: 1 },
      uTurn: { value: 0 },
      uRadius: { value: spec.radius },
      uSize: { value: POINT_SIZE },
      uReferenceDepth: { value: REFERENCE_DEPTH },
      uSizeLeast: { value: SIZE_LEAST },
      uSizeMost: { value: SIZE_MOST },
      uNearFrom: { value: NEAR_FROM },
      uNearFull: { value: NEAR_FULL },
      uFarFrom: { value: FAR_FROM },
      uFarGone: { value: FAR_GONE },
      uAlpha: { value: ALPHA_FULL },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = `universe-group:${spec.id}`;
  points.frustumCulled = false;
  // Nothing is drawn until the first frame poses it.
  points.visible = false;
  points.position.set(...spec.centre);
  points.scale.setScalar(spec.radius);
  return {
    key: keyOf(spec),
    spec,
    points,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** The superclusters of one driver: made on attach, put in whichever scene the driver is attached to, freed with it. */
export function createGroupLayer(): GroupLayer {
  let built = new Map<string, Built>();
  let inScene: THREE.Scene | null = null;

  const takeOut = (entry: Built) => {
    if (inScene !== null) inScene.remove(entry.points);
  };
  const moveInto = (space: BuiltSpace) => {
    if (inScene === space.scene) return;
    for (const entry of built.values()) takeOut(entry);
    inScene = space.scene;
    for (const entry of built.values()) space.scene.add(entry.points);
  };

  return {
    attach(space, groups) {
      const next = new Map<string, Built>();
      for (const spec of groups) {
        const kept = built.get(spec.id);
        if (kept !== undefined && kept.key === keyOf(spec)) {
          next.set(spec.id, kept);
          continue;
        }
        // A cluster formed (or the place changed): the old points are replaced, the old are freed.
        if (kept !== undefined) {
          takeOut(kept);
          kept.dispose();
        }
        const made = build(spec);
        next.set(spec.id, made);
        // Into the scene it is already in; `moveInto` below puts it in a new one.
        inScene?.add(made.points);
      }
      for (const [id, old] of built) {
        if (next.has(id)) continue;
        takeOut(old);
        old.dispose();
      }
      built = next;
      moveInto(space);
    },
    compile(renderer, space) {
      for (const { points } of built.values()) {
        const was = points.visible;
        // `compile` skips what is not visible; what it collects is taken at once, so it may be hidden again.
        points.visible = true;
        renderer.compileAsync(points, space.camera, space.scene).catch(() => undefined);
        points.visible = was;
      }
    },
    show(frame) {
      moveInto(frame.space);
      const keep = frame.keep ?? 1;
      const scale = (frame.stopRadii ?? REFERENCE_DEPTH) / REFERENCE_DEPTH;
      const pixelRatio = cappedPixelRatio(frame.space.pixelRatio.value);
      for (const { spec, points } of built.values()) {
        const state = frame.stateOf(spec.id);
        const away = Math.hypot(
          frame.cameraAt[0] - spec.centre[0],
          frame.cameraAt[1] - spec.centre[1],
          frame.cameraAt[2] - spec.centre[2],
        );
        // Every point is within one radius of the centre, so the nearest is `away - radius` off: if even that one is gone, so are all.
        const gone = (away - spec.radius) / spec.radius >= FAR_GONE * scale;
        if (state === 'hidden' || gone || keep <= 0) {
          points.visible = false;
          continue;
        }
        points.visible = true;
        const uniforms = points.material.uniforms;
        uniforms['uKeep']!.value = keep;
        uniforms['uFarFrom']!.value = FAR_FROM * scale;
        uniforms['uFarGone']!.value = FAR_GONE * scale;
        uniforms['uTurn']!.value = frame.reducedMotion ? 0 : frame.time * TURN_RATE;
        uniforms['uAlpha']!.value = state === 'full' ? ALPHA_FULL : ALPHA_DIM;
        // The cap: the scene's pixel ratio is already held to the drawing buffer's, and is held to it again here.
        uniforms['uSize']!.value = POINT_SIZE * pixelRatio;
        uniforms['uSizeLeast']!.value = SIZE_LEAST * pixelRatio;
        uniforms['uSizeMost']!.value = SIZE_MOST * pixelRatio;
      }
    },
    hide() {
      for (const { points } of built.values()) points.visible = false;
    },
    dispose() {
      for (const entry of built.values()) {
        takeOut(entry);
        entry.dispose();
      }
      built = new Map();
      inScene = null;
    },
  };
}
