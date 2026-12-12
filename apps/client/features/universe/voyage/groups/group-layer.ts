import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { cappedPixelRatio } from '../../space/frame-clock';
import { smooth } from '../../space/paint';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { groupField, NO_SLOT, type ClusterPlace, type GroupField } from './group-field';

/**
 * The superclusters in the three.js scene: for each one a single `Points` of its seeded field (`group-field.ts`) in a unit
 * ball, scaled to the supercluster's radius and moved to its centre from the layout, as the web's layer (`web-layer.ts`)
 * does for the web. Only the structure round the stars is drawn here; the stars are the scene's, at their layout places.
 * No raycasting, no buttons and no text: names and taps are named buttons over the canvas.
 *
 * **One `Points` for each supercluster, not one for all.** Each has its own state (the one you are in is whole and the
 * others are dim) and its own field, which changes when a cluster forms in it; one merged `Points` would be rebuilt
 * whenever any of them changed and could not be dimmed by parts. One draw call each, for a person's handful.
 *
 * **Dots and glows.** A thread's dots and a clump's glow are the same size at the supercluster's stop on any screen (a
 * phone's, where the mock was made: {@link GLOW_PER_RADIUS}), and wider as the camera comes nearer, as a point's are. A
 * glow that grows past half of {@link GLOW_MOST} fades out rather than becoming a blot.
 *
 * **A cluster's stop** (`GroupsFrame.open`). As the camera comes in to a cluster, the rest of the structure steps back to
 * {@link FIELD_AT_CLUSTER} of its light, the clump lit over that cluster's stars opens (fades) so the stars are seen, and
 * that cluster's scenery (the smudges round it) comes in. Nothing turns: the clumps where clusters stand are tied to the
 * stars' places, which never move.
 */

/**
 * A thread's dot is this many layout points wide (times its size) when the camera stands at the supercluster's stop
 * (`GroupsFrame.stopRadii`), and grows only by the square root of how much nearer the camera is (the mock's
 * `sqrt(cam.D / dz)`), held between {@link SIZE_LEAST} and {@link SIZE_MOST} (the mock's 2.4 of radius): a crisp speck
 * the camera comes near stays a speck, never a disc.
 */
export const POINT_SIZE = 1.5;
export const REFERENCE_DEPTH = 2;
export const SIZE_LEAST = 0.8;
export const SIZE_MOST = 4.5;
/**
 * A glow's width at the supercluster's stop: its radius (in radii of the supercluster) times this many layout points, on
 * any screen (a phone's stop shows a supercluster about this wide in radius), and wider as the camera comes nearer.
 */
export const GLOW_PER_RADIUS = 200;
/** A glow wider than half this fades, and is gone at this width (layout points): one the camera comes near is not a blot. */
export const GLOW_MOST = 120;
/**
 * How wide, in radius, a supercluster is drawn at its stop on the phone the mock was made for (layout points). A screen
 * that draws it wider (`GroupsFrame.stopScale` times this) draws its glows that much wider, its dots wider by the square
 * root, and more of its threads' dots ({@link THREAD_SHARE} on a phone, all of them from two and a half times as wide),
 * so it is the mock's supercluster seen larger, not the same few dots spread thin.
 */
export const MOCK_RADIUS_PX = 195;
export const THREAD_SHARE = 0.4;
/** How wide a supercluster is drawn, as a multiple of the mock's phone, with its radius `radiusPx` wide on screen at its stop. */
export const stopScaleOf = (radiusPx: number): number => Math.max(1, radiusPx / MOCK_RADIUS_PX);

/**
 * What the camera's distance does to each point, in radii of the supercluster (the distance along the view, as the shader
 * measures it). A point nearer than {@link NEAR_FROM} is gone and whole from {@link NEAR_FULL}, so nothing the camera
 * passes through becomes a veil (the mock's `sstep(cam.D * 0.03, cam.D * 0.2, dz)`); a glow, larger, is whole only from
 * {@link GLOW_NEAR_FULL}. A point farther than {@link FAR_FROM} thins out and is gone at {@link FAR_GONE}, so the
 * structure fades as the camera climbs away to the web, which takes over.
 */
export const NEAR_FROM = 0.02;
export const NEAR_FULL = 0.12;
export const GLOW_NEAR_FULL = 0.5;
export const FAR_FROM = 3;
export const FAR_GONE = 6;
export const WEB_FAR_FROM = 1.3;
export const WEB_FAR_GONE = 2.4;
/** The far fade, in radii of a supercluster: from the stop's own, or past the web stop where the screen has one. */
export const farOf = (stopRadii: number, webRadii?: number): { readonly from: number; readonly gone: number } => {
  const scale = stopRadii / REFERENCE_DEPTH;
  return {
    from: Math.max(FAR_FROM * scale, (webRadii ?? 0) * WEB_FAR_FROM),
    gone: Math.max(FAR_GONE * scale, (webRadii ?? 0) * WEB_FAR_GONE),
  };
};

/** How much of a point's light shows in a supercluster you are in (`full`) and in one you are not (`dim`). */
export const ALPHA_FULL = 0.85;
export const ALPHA_DIM = 0.3;
/** A scenery clump's glow and dots, and yours: scenery is dim (the owner's rule), yours is lit. */
export const GLOW_SCENERY = 0.25;
export const GLOW_MINE = 0.9;
export const GLOW_SMUDGE = 0.65;
export const DOT_SCENERY = 0.85;
/**
 * A clump's dots, and a lit clump's: lighter than a thread's, because twenty of them overlap in a few pixels and the light
 * adds up; at full light a clump blows out to white, where the mock's keep their cream and rose.
 */
export const DOT_CLUMP = 0.5;
export const DOT_MINE = 0.8;
/** At a cluster's stop, the rest of the structure keeps this share of its light. */
export const FIELD_AT_CLUSTER = 0.3;
/**
 * On a phone the cluster stop's scenery (the smudges round its stars, the rest of the structure and the threads' dots) is
 * dimmer still, so the stars stand out from it (owner, 12 December: "in cluster in mobile stars/planets are very less
 * visible due to bg"): this share of its light at a phone's width, whole from {@link SCENERY_FULL_FROM} (a tablet's) up.
 * The mock's cluster is kept: only how much of it shows on a small screen changes.
 */
export const SCENERY_ON_PHONE = 0.55;
const SCENERY_PHONE_UP_TO = 440;
const SCENERY_FULL_FROM = 700;
/** The share of the cluster scenery's light to show on a stage `width` points wide: smooth between a phone and a tablet. */
export const sceneryShare = (width: number): number =>
  SCENERY_ON_PHONE + (1 - SCENERY_ON_PHONE) * smooth(SCENERY_PHONE_UP_TO, SCENERY_FULL_FROM, width);
/** A cluster's stars are lit this much more, standing, on a phone at its stop (the touch's light goes from here to full). */
export const STARS_LIT_ON_PHONE = 0.6;
/** The share of standing light a cluster's stars take on a stage `width` points wide: none from a tablet's width up. */
export const starsLitShare = (width: number): number =>
  STARS_LIT_ON_PHONE * (1 - smooth(SCENERY_PHONE_UP_TO, SCENERY_FULL_FROM, width));

/**
 * A cluster opens between these multiples of its stop's distance from the camera: whole at its stop and nearer, closed
 * from a little over twice as far.
 */
export const OPEN_WHOLE_AT = 1.4;
export const OPEN_GONE_AT = 2.4;

/**
 * The constants above hold for a camera that stands {@link REFERENCE_DEPTH} radii of the supercluster from it at its stop,
 * which the layer was made for. A phone frames a supercluster from farther in radii than a desktop does (a narrow screen fits
 * the width), so the driver says how many (`GroupsFrame.stopRadii`) and the far fade is measured in that: whole at the stop,
 * thinning from a half as far again, gone at twice as far again.
 */

/** A mirror of the shader's rule for one point, `depth` radii of the supercluster from the camera: 0 to 1. */
export const fadeAt = (depth: number, stopRadii: number = REFERENCE_DEPTH): number => {
  const scale = stopRadii / REFERENCE_DEPTH;
  return smooth(NEAR_FROM, NEAR_FULL, depth) * (1 - smooth(FAR_FROM * scale, FAR_GONE * scale, depth));
};

/** How open a cluster is, 0 to 1, with the camera `distance` from its centre and its stop `stopDistance` from it. */
export const openness = (distance: number, stopDistance: number): number =>
  1 - smooth(OPEN_WHOLE_AT * stopDistance, OPEN_GONE_AT * stopDistance, distance);

/** How a supercluster is shown: whole, dim (one you are not in) or not at all. */
export type GroupState = 'full' | 'dim' | 'hidden';

/** One supercluster to draw, from the layout. */
export interface GroupSpec {
  readonly id: string;
  /** Its centre on the ground, `y` 0 (the layout's `{x, z}`), in scene units. */
  readonly centre: Vec3;
  /** Its radius in scene units (`SUPERCLUSTER_RADIUS`). */
  readonly radius: number;
  /** Where its clusters are, as shares of the radius (`clusterPlacesOf`), in the order they formed. */
  readonly clusters: readonly ClusterPlace[];
}

/** The cluster the camera is at or coming to: which supercluster, its place in it, and how open (`openness`). */
export interface OpenCluster {
  readonly superclusterId: string;
  readonly slot: number;
  readonly openness: number;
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
  /** How wide a supercluster is drawn at its stop on this screen, over the mock's phone (`stopScaleOf`); left out, 1. */
  readonly stopScale?: number;
  /**
   * Where the screen has a web stop: how many radii of a supercluster that stop stands from the universe's middle. The
   * superclusters are seen there, each its shape and its colour (the mock), so they thin out only past it
   * ({@link WEB_FAR_FROM} and {@link WEB_FAR_GONE} times as far), on the way out to the other universes.
   */
  readonly webRadii?: number;
  /** The cluster the camera is at or coming to, if any. */
  readonly open?: OpenCluster;
  /**
   * How much of a cluster's scenery shows while it is open, 0 to 1 (`sceneryShare`: less on a phone); left out, all of it.
   */
  readonly scenery?: number;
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
  /** Poses every supercluster for this frame: its state, what the camera's distance does to its points, and the cluster open. */
  show(frame: GroupsFrame): void;
  /** Takes none of them out of the scene but draws none: this screen is at a stop that shows no supercluster. */
  hide(): void;
  /** Takes them out of the scene and frees what they hold on the GPU. */
  dispose(): void;
}

/** No cluster is open: a slot no point has. */
const NONE_OPEN = -10;

const VERTEX = /* glsl */ `
  attribute vec3 aColour;
  attribute float aRank;
  attribute float aSize;
  attribute float aGlow;
  attribute float aMine;
  attribute float aSmudge;
  attribute float aSlot;
  attribute float aThread;
  uniform float uKeep;
  uniform float uThreadShare;
  uniform float uStopScale;
  uniform float uRadius;
  uniform float uSize;
  uniform float uStopRadii;
  uniform float uSizeLeast;
  uniform float uSizeMost;
  uniform float uGlowScale;
  uniform float uGlowMost;
  uniform float uGlowSmudge;
  uniform float uNearFrom;
  uniform float uNearFull;
  uniform float uGlowNearFull;
  uniform float uFarFrom;
  uniform float uFarGone;
  uniform float uOpenSlot;
  uniform float uOpen;
  uniform float uScenery;
  uniform float uFieldAtCluster;
  uniform float uGlowScenery;
  uniform float uGlowMine;
  uniform float uDotScenery;
  uniform float uDotClump;
  uniform float uDotMine;
  varying vec3 vColour;
  varying float vAlpha;
  varying float vGlow;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    // How far the point is along the view, in radii of the supercluster.
    float depth = max(-view.z, 0.0001) / uRadius;
    // A small screen draws a share of the threads' dots; all of them thin out together as the camera comes to a star.
    float kept = step(aRank, uKeep * mix(1.0, uThreadShare, aThread));
    float fade = smoothstep(uNearFrom, uNearFull, depth) * (1.0 - smoothstep(uFarFrom, uFarGone, depth)) * kept;
    // 1 for a point of the cluster that is open (its clump or its smudges).
    float isOpen = step(abs(aSlot - uOpenSlot), 0.5) * step(-0.5, aSlot);
    // A cluster's smudges show only at its stop; there the rest steps back, and the clump over its stars opens.
    float shown = aSmudge > 0.5
      ? isOpen * uOpen
      : mix(1.0, uFieldAtCluster, uOpen) * (1.0 - isOpen * uOpen);
    float dotSize = clamp(uSize * aSize * sqrt(uStopScale * uStopRadii / depth), uSizeLeast, uSizeMost);
    float wide = 2.0 * aSize * uGlowScale * uStopScale * uStopRadii / depth;
    float most = uGlowMost * uStopScale;
    float glowSize = min(wide, most);
    // A clump's glow fades close up; a smudge's is made to be seen close, at its cluster's stop.
    float glowLight = aSmudge > 0.5
      ? uGlowSmudge
      : mix(uGlowScenery, uGlowMine, aMine) * smoothstep(uNearFull, uGlowNearFull, depth);
    glowLight *= 1.0 - smoothstep(most * 0.5, most, wide);
    float clumpDot = aThread > 0.5 || aSmudge > 0.5 ? uDotScenery : mix(uDotClump, uDotMine, aMine);
    float light = aGlow > 0.5 ? glowLight : clumpDot;
    // At a cluster's stop the scenery shows only this share of its light (a phone's is dimmer, so the stars stand out).
    vAlpha = fade * shown * light * mix(1.0, uScenery, uOpen);
    gl_PointSize = (aGlow > 0.5 ? glowSize : dotSize) * kept * step(0.002, vAlpha);
    vColour = aColour;
    vGlow = aGlow;
  }
`;
const FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vAlpha;
  varying float vGlow;
  uniform float uAlpha;
  void main() {
    float edge = length(gl_PointCoord - vec2(0.5)) * 2.0;
    // A dot is a crisp speck, as the mock fills each one (a hard edge, smoothed over the last fraction of a pixel). A glow
    // is the mock's knot glow: a third of its light at 0.45 of its radius, none at its edge.
    float soft = vGlow > 0.5
      ? (edge < 0.45 ? mix(1.0, 0.33, edge / 0.45) : mix(0.33, 0.0, (edge - 0.45) / 0.55)) * step(edge, 1.0)
      : 1.0 - smoothstep(0.7, 1.0, edge);
    float alpha = uAlpha * vAlpha * soft;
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
  geometry.setAttribute('aGlow', new THREE.BufferAttribute(field.glows, 1));
  geometry.setAttribute('aMine', new THREE.BufferAttribute(field.mine, 1));
  geometry.setAttribute('aSmudge', new THREE.BufferAttribute(field.smudges, 1));
  geometry.setAttribute('aSlot', new THREE.BufferAttribute(field.slots, 1));
  geometry.setAttribute('aThread', new THREE.BufferAttribute(field.threads, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uKeep: { value: 1 },
      uThreadShare: { value: THREAD_SHARE },
      uStopScale: { value: 1 },
      uRadius: { value: spec.radius },
      uSize: { value: POINT_SIZE },
      uStopRadii: { value: REFERENCE_DEPTH },
      uSizeLeast: { value: SIZE_LEAST },
      uSizeMost: { value: SIZE_MOST },
      uGlowScale: { value: GLOW_PER_RADIUS },
      uGlowMost: { value: GLOW_MOST },
      uGlowSmudge: { value: GLOW_SMUDGE },
      uNearFrom: { value: NEAR_FROM },
      uNearFull: { value: NEAR_FULL },
      uGlowNearFull: { value: GLOW_NEAR_FULL },
      uFarFrom: { value: FAR_FROM },
      uFarGone: { value: FAR_GONE },
      uOpenSlot: { value: NONE_OPEN },
      uOpen: { value: 0 },
      uScenery: { value: 1 },
      uFieldAtCluster: { value: FIELD_AT_CLUSTER },
      uGlowScenery: { value: GLOW_SCENERY },
      uGlowMine: { value: GLOW_MINE },
      uDotScenery: { value: DOT_SCENERY },
      uDotClump: { value: DOT_CLUMP },
      uDotMine: { value: DOT_MINE },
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
      const stopRadii = frame.stopRadii ?? REFERENCE_DEPTH;
      const stopScale = Math.max(1, frame.stopScale ?? 1);
      const far = farOf(stopRadii, frame.webRadii);
      const pixelRatio = cappedPixelRatio(frame.space.pixelRatio.value);
      for (const { spec, points } of built.values()) {
        const state = frame.stateOf(spec.id);
        const away = Math.hypot(
          frame.cameraAt[0] - spec.centre[0],
          frame.cameraAt[1] - spec.centre[1],
          frame.cameraAt[2] - spec.centre[2],
        );
        // Every point is within one radius of the centre, so the nearest is `away - radius` off: if even that one is gone, so are all.
        const gone = (away - spec.radius) / spec.radius >= far.gone;
        if (state === 'hidden' || gone || keep <= 0) {
          points.visible = false;
          continue;
        }
        points.visible = true;
        const uniforms = points.material.uniforms;
        const open = frame.open !== undefined && frame.open.superclusterId === spec.id ? frame.open : undefined;
        uniforms['uKeep']!.value = keep;
        uniforms['uStopScale']!.value = stopScale;
        uniforms['uThreadShare']!.value = Math.min(1, THREAD_SHARE * stopScale);
        uniforms['uStopRadii']!.value = stopRadii;
        uniforms['uFarFrom']!.value = far.from;
        uniforms['uFarGone']!.value = far.gone;
        uniforms['uAlpha']!.value = state === 'full' ? ALPHA_FULL : ALPHA_DIM;
        uniforms['uOpenSlot']!.value = open === undefined || open.slot === NO_SLOT ? NONE_OPEN : open.slot;
        uniforms['uOpen']!.value = open?.openness ?? 0;
        uniforms['uScenery']!.value = frame.scenery ?? 1;
        // The cap: the scene's pixel ratio is already held to the drawing buffer's, and is held to it again here.
        uniforms['uSize']!.value = POINT_SIZE * pixelRatio;
        uniforms['uSizeLeast']!.value = SIZE_LEAST * pixelRatio;
        uniforms['uSizeMost']!.value = SIZE_MOST * pixelRatio;
        uniforms['uGlowScale']!.value = GLOW_PER_RADIUS * pixelRatio;
        uniforms['uGlowMost']!.value = GLOW_MOST * pixelRatio;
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
