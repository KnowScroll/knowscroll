import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { smooth } from '../../space/paint';
import type { BuiltSpace } from '../../space/scene/build-scene';
import { pixelTexture } from '../../space/scene/context';
import { radialGlow } from '../../space/texture-data';
import { webField, type WebField } from './web-field';
import { HERE_GLOW_RADIUS, HERE_GLOW_STOPS, WEB_HALO_RADIUS, WEB_HALO_STOPS } from './web-look';

/**
 * Your universe as the web, in the three.js scene: one `Points` of a seeded web (`web-field.ts`) in a unit ball, scaled to
 * the web's radius and moved to where your stars are, with a warm halo round it (the rim of the flat bubble) and a glow
 * where your stars are ("You are here"). One camera flies from the ground to the outer stop (D-107), so the web is in the
 * same scene as the suns and the camera really flies into it: it is the driver's, added to a scene when the screen has a
 * web stop (`VoyageControl.web`) and to no other, and it thins as the camera passes in by dropping points (each point has
 * a rank, and only those under the share are kept) rather than by dimming them.
 */

/**
 * A web seen small (the outer stop, a third as wide as at the web stop) keeps only some of its points and dims them, as a
 * friend's small bubble does: all five thousand in a disc of fifty points would only be a white blot. `detailAt` is 0 at
 * {@link DETAIL_FROM} points of radius and 1 at {@link DETAIL_FULL}.
 */
const DETAIL_FROM = 45;
const DETAIL_FULL = 150;
/** The share of the points a small web keeps, and the brightness of a point at the least and the most detail. */
const KEPT_LEAST = 0.2;
const ALPHA_FAR = 0.55;
const ALPHA_NEAR = 0.8;
const detailAt = (radiusPx: number): number => smooth(DETAIL_FROM, DETAIL_FULL, radiusPx);
const keptAt = (radiusPx: number): number => KEPT_LEAST + (1 - KEPT_LEAST) * detailAt(radiusPx);

/** A point is this many layout points wide (drawn as a soft square, as the mock's dots are). */
const POINT_SIZE = 1.7;
/**
 * The halo and the glow are warm, as the flat bubble's: `rgb(255,214,176)` and a little yellower. The Universe's renderer
 * outputs linear (`outputColorSpace`), so these values reach the screen as they are, exactly as the points' hex does.
 */
export const HALO_COLOUR = new THREE.Color(255 / 255, 214 / 255, 176 / 255);
export const GLOW_COLOUR = new THREE.Color(255 / 255, 228 / 255, 172 / 255);
/** The glow breathes a little, unless motion is not welcome: its brightness at the least, and its rate (radians a second). */
const GLOW_LEAST = 0.82;
const GLOW_RATE = 1.7;

const VERTEX = /* glsl */ `
  attribute vec3 aColour;
  attribute float aRank;
  uniform float uKeep;
  uniform float uSize;
  varying vec3 vColour;
  varying float vKept;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    vKept = step(aRank, uKeep);
    gl_PointSize = uSize * vKept;
    vColour = aColour;
  }
`;
const FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vKept;
  uniform float uAlpha;
  void main() {
    if (vKept < 0.5) discard;
    gl_FragColor = vec4(vColour, uAlpha);
  }
`;

/** What the driver says of each frame. */
export interface WebFrame {
  /** The scene the web lives in, and where your stars are and how wide the web is round them (scene units). */
  readonly space: BuiltSpace;
  readonly centre: Vec3;
  readonly radius: number;
  /**
   * Where the warm glow of "You are here" stands, as an offset from `centre` in scene units; absent, at the centre. A universe
   * whose stars have groups (#871) puts it on the supercluster the person is in.
   */
  readonly glowOffset?: Vec3;
  /** How much of the web is drawn, 0 to 1 (`web-look.ts`). */
  readonly share: number;
  /** How wide the web's radius is on screen, in layout points: a far, small web keeps fewer points and dims, as a small bubble does. */
  readonly radiusPx: number;
  /**
   * How far the camera stands from the web's middle, as a multiple of its radius. The halo is a screen-facing disc that
   * stands about the web, so while the camera is inside the web it would be a veil over the whole view: it fades out
   * as the camera passes inside ({@link HALO_CLEAR_FROM} to {@link HALO_FULL_FROM}).
   */
  readonly cameraRadii: number;
  /** Scene time, in seconds, for the glow's breath. */
  readonly time: number;
  readonly reducedMotion: boolean;
}

/** The halo is gone with the camera at or inside the web's radius, and whole from this many radii out. */
export const HALO_CLEAR_FROM = 1;
export const HALO_FULL_FROM = 1.6;

export interface WebLayer {
  /**
   * The driver is attached to `space` (a new scene was built, or the first): where the screen has a web stop (`wanted`),
   * builds the web if it is not (its points are made here, not mid-flight), and moves it into the new scene, so that
   * scene takes its programs before the old one frees them (`space-renderer.ts` `setDefinition`).
   */
  attach(space: BuiltSpace, wanted: boolean): void;
  /** Starts linking the web's programs without waiting for the first frame it is drawn in (as the globe's are). */
  compile(renderer: THREE.WebGLRenderer, space: BuiltSpace): void;
  /** Poses the web for this frame: adds it to the scene on first need, and draws nothing once `share` is 0. */
  show(frame: WebFrame): void;
  /** Takes the web out of the scene: this screen has no web stop. */
  hide(): void;
  /** Frees what the web holds. */
  dispose(): void;
}

interface Built {
  readonly group: THREE.Group;
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly halo: THREE.Sprite;
  readonly glow: THREE.Sprite;
  readonly dispose: () => void;
}

const additiveSprite = (map: THREE.Texture, colour: THREE.Color, additive: boolean): THREE.Sprite =>
  new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      color: colour,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      ...(additive ? { blending: THREE.AdditiveBlending } : {}),
    }),
  );

/** The web is the same for everyone: made once for the page, and each driver only puts it on the GPU. */
let field: WebField | null = null;

function build(): Built {
  field ??= webField();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(field.positions, 3));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(field.colours, 3));
  geometry.setAttribute('aRank', new THREE.BufferAttribute(field.ranks, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uKeep: { value: 0 }, uSize: { value: POINT_SIZE }, uAlpha: { value: 0.8 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const haloMap = pixelTexture(radialGlow(WEB_HALO_STOPS, 256));
  const glowMap = pixelTexture(radialGlow(HERE_GLOW_STOPS, 128));
  const halo = additiveSprite(haloMap, HALO_COLOUR, false);
  const glow = additiveSprite(glowMap, GLOW_COLOUR, true);
  // The halo is the rim round the web, the glow is where your stars are: both about the web's own middle.
  // Nothing is drawn until the web is posed: no point is kept and neither sprite has any light.
  halo.material.opacity = 0;
  glow.material.opacity = 0;
  halo.renderOrder = 1;
  glow.renderOrder = 2;
  const group = new THREE.Group();
  group.name = 'universe-web';
  group.add(halo, points, glow);
  return {
    group,
    points,
    halo,
    glow,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      haloMap.dispose();
      glowMap.dispose();
      halo.material.dispose();
      glow.material.dispose();
    },
  };
}

/** The web of one driver: made once, put in whichever scene the driver is attached to, gone when the screen has no web stop. */
export function createWebLayer(): WebLayer {
  let built: Built | null = null;
  let inScene: THREE.Scene | null = null;
  const takeOut = () => {
    if (built !== null && inScene !== null) inScene.remove(built.group);
    inScene = null;
  };
  const moveInto = (space: BuiltSpace) => {
    if (built === null || inScene === space.scene) return;
    takeOut();
    space.scene.add(built.group);
    inScene = space.scene;
  };
  return {
    attach(space, wanted) {
      if (wanted) built ??= build();
      if (built === null) return;
      moveInto(space);
      // Drawn (and so compiled by a scene's `compile`) but empty, until the first frame poses it.
      built.group.visible = true;
    },
    compile(renderer, space) {
      if (built === null) return;
      const { group } = built;
      const was = group.visible;
      // `compile` skips what is not visible; what it collects is taken at once, so the group may be hidden again.
      group.visible = true;
      renderer.compileAsync(group, space.camera, space.scene).catch(() => undefined);
      group.visible = was;
    },
    show(frame) {
      const { space, share } = frame;
      if (share <= 0.001) {
        // Nothing of it to see: leave it in the scene, hidden, so the next time it is wanted costs no build.
        if (built !== null) built.group.visible = false;
        return;
      }
      built ??= build();
      moveInto(space);
      const { group, points, halo, glow } = built;
      group.visible = true;
      group.position.set(...frame.centre);
      group.scale.setScalar(frame.radius);
      // The group's scale is the web's radius, so the sprites are sized in shares of it (a sprite's scale is its width).
      halo.scale.setScalar(2 * WEB_HALO_RADIUS);
      glow.scale.setScalar(2 * HERE_GLOW_RADIUS);
      // The glow is a child of the group, which is scaled by the web's radius: its offset is in shares of it.
      const offset = frame.glowOffset ?? [0, 0, 0];
      glow.position.set(offset[0] / frame.radius, offset[1] / frame.radius, offset[2] / frame.radius);
      // Thinning: only the points whose rank is under the share are drawn, and the rim and the glow fade with it.
      points.material.uniforms['uKeep']!.value = share * keptAt(frame.radiusPx);
      points.material.uniforms['uAlpha']!.value = ALPHA_FAR + (ALPHA_NEAR - ALPHA_FAR) * detailAt(frame.radiusPx);
      points.material.uniforms['uSize']!.value = POINT_SIZE * space.pixelRatio.value;
      halo.material.opacity = smooth(0, 1, share) * smooth(HALO_CLEAR_FROM, HALO_FULL_FROM, frame.cameraRadii);
      const breath = frame.reducedMotion
        ? 1
        : GLOW_LEAST + (1 - GLOW_LEAST) * (0.5 + 0.5 * Math.sin(frame.time * GLOW_RATE));
      glow.material.opacity = smooth(0, 1, share) * breath;
    },
    hide() {
      if (built !== null) built.group.visible = false;
    },
    dispose() {
      takeOut();
      built?.dispose();
      built = null;
    },
  };
}
