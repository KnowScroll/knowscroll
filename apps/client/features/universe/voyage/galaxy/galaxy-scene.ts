/**
 * One galaxy as three.js objects (#928), shared by the gallery's own renderer (`galaxy-renderer.ts`) and by the Universe's
 * camera driver (`galaxy-layer.ts`), so both draw one thing. Loaded on demand with them, so three.js stays out of every other
 * bundle. It builds, once, into a scene the caller owns:
 *
 * - the spiral's 3,600 points (each twinkling a little, as the trial's stars do), the crowded middle's 1,100 and its glow, on the
 *   background layer, so
 *   the black hole's lens bends them with the deep field;
 * - its stars, each an ordinary solar system (`buildSystem`) drawn `starScale` of its size on its arm slot, never bent;
 * - the black hole at the middle, one square facing the camera with its own shader (`black-hole-shader.ts`).
 *
 * What shows at each distance is `galaxy-look.ts`'s. `update` is a pure function of what it is handed: it poses the objects
 * for one frame and says where the places stand on screen and where the one lens goes. Drawing the scene (the camera, the
 * sky pass that bends the background) is the caller's.
 */
import * as THREE from 'three';
import { hexToUnit, seededRandom, smooth } from '../../space/paint';
import { buildSystem, type SystemBuild } from '../../space/scene/build-scene';
import { pixelTexture, type SceneContext } from '../../space/scene/context';
import { BACKGROUND_LAYER } from '../../space/scene/sky';
import type { SpaceSystemDefinition } from '../../space/space-definition';
import type { Lens } from '../sky-lens';
import { focalOf, type ViewSize } from '../voyage-chains';
import { BLACK_HOLE_FRAGMENT, BLACK_HOLE_VERTEX, QUAD_RADII } from './black-hole-shader';
import { galaxyHaze, HAZE_REACH } from './galaxy-haze';
import { galaxyLook, type GalaxyLook } from './galaxy-look';
import { FRONT_EDGE, type MomentState } from './galaxy-moment';
import {
  corePoints,
  SPIRAL_COLOURS,
  spiralPoints,
  starSlot,
  type GalaxyShape,
  type SpiralPoints,
} from './galaxy-shape';
import { HOLE_FLOOR_PX, HOLE_SHARE, leanFor, type GalaxyDistances, type GalaxyScale } from './galaxy-stops';
import { systemFade, type SystemFade } from '../../space/scene/system-fade';

/** What is drawn of one galaxy: its name, shape, size, place and stars. */
export interface GalaxySubject {
  readonly name: string;
  readonly shape: GalaxyShape;
  readonly scale: GalaxyScale;
  readonly centre: { readonly x: number; readonly z: number };
  /** Its stars, in the order they formed (each was a topic): the first takes the first slot and none ever moves. */
  readonly stars: readonly SpaceSystemDefinition[];
  /**
   * The star the galaxy was, its planets the galaxy's stars in the order they formed (same count). Given only where the moment
   * of promotion is played (`galaxy-moment.ts`): it is built then, and not otherwise.
   */
  readonly before?: SpaceSystemDefinition;
}

/** One frame of one galaxy. */
export interface GalaxySceneFrame {
  /** Scene time, seconds: planets' orbits, the suns' pulse, the hole's knots, the points' twinkle. */
  readonly t: number;
  /** False under reduced motion: nothing moves by itself. */
  readonly motion: boolean;
  /** How far the galaxy has turned about its axis, radians. */
  readonly turn: number;
  readonly distances: GalaxyDistances;
  /** How far the camera is from the galaxy's middle: what the windows of `galaxy-look.ts` are measured by. */
  readonly distance: number;
  /** How much of the whole is shown, 0 to 1 (the Universe's web takes the bodies away as it comes in); 1 absent. */
  readonly share?: number;
  /** The moment of promotion is playing: what it holds back, and how its star becomes the galaxy. Absent at rest. */
  readonly moment?: MomentState;
  /**
   * Near a planet that star's sun shrinks away as the voyage's does at a planet (`planet-close-up.ts`: its glows to 0.15,
   * the sun gone once the planet is near), by `share` (0 at its star's stop, 1 at the planet's; the camera's turn toward
   * the day side is the caller's). Going on down to the ground, the planet's air thins and its moon fades, as the voyage
   * hands them over.
   */
  readonly dayside?: {
    readonly star: number;
    /** The planet's index in its star. */
    readonly index: number;
    readonly share: number;
  };
}

/** A place on screen, in layout points. */
export interface PlaceOnScreen {
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  /** In front of the camera. */
  readonly visible: boolean;
}

/**
 * How the black hole's disc is turned on the screen: its axis as a unit direction (y down, toward the camera's side of the disc)
 * and how much of the axis shows (0 face on, 1 edge on).
 */
export interface GalaxyDisc {
  readonly axisX: number;
  readonly axisY: number;
  readonly axisLength: number;
}

/** What `update` says of the frame it posed. */
export interface GalaxySceneView {
  readonly look: GalaxyLook;
  /** The galaxy, and its black hole, which stands at its middle. */
  readonly galaxy: PlaceOnScreen;
  readonly heart: PlaceOnScreen;
  /** Each star (a sun, by its ordinal), and its planets (by ordinal, then index) as the star's system built them. */
  readonly stars: readonly {
    readonly id: string;
    readonly name: string;
    readonly sun: PlaceOnScreen;
    readonly planets: readonly (PlaceOnScreen & { readonly id: string; readonly name: string })[];
  }[];
  /** The hole's one lens; null while it bends nothing. */
  readonly lens: Lens | null;
  /** How the hole's disc is turned on the screen (the fall draws its matter in the disc's plane). */
  readonly disc: GalaxyDisc;
}

export interface GalaxyScene {
  /** Everything of the galaxy: the caller adds it to its scene, and removes it again before it frees the scene. */
  readonly root: THREE.Group;
  /** Poses the galaxy for a frame whose camera is `camera` (its world matrices up to date). */
  update(frame: GalaxySceneFrame, camera: THREE.PerspectiveCamera, size: ViewSize): GalaxySceneView;
  /** Shows or hides all of it. */
  setVisible(visible: boolean): void;
  /**
   * The moment of promotion is over: the star the galaxy was is freed (its textures are the context's, freed with the galaxy).
   * Nothing else changes. Does nothing where no star was built.
   */
  endMoment(): void;
  /**
   * Lights a star (by its topic's id) or a planet of one (by its facet's id) softly, by `share` 0 to 1: the touch light-up of a
   * named button (`touch-light.ts`), as the scene lights the stars and planets it builds. An id it does not hold is ignored.
   */
  light(id: string, share: number): void;
  /** Frees the galaxy's own geometries, materials and textures (the built systems' textures are the context's). */
  dispose(): void;
}

/** The hole's Einstein radius, in shadow radii: just outside the shadow, so the sky it shows between them is turned over. */
const HOLE_EINSTEIN = 1.28;
/** The crowded middle's stars are this much dimmer than the spiral's, so they never drown the hole's disc. */
const CORE_BRIGHTNESS = 0.62;
/** No turn: a ring handed over keeps its own tilt. */
const STILL = new THREE.Quaternion();

/**
 * The spiral's points: a speck each, never smaller than 0.4 of a point nor larger than 2.4 in radius (the prototype's
 * `points`), twinkling between 0.85 and 1 at its own pace (the trial's stars twinkle; the prototype's are still).
 */
const SPIRAL_VERTEX = /* glsl */ `attribute float aSize; attribute vec3 aColour; attribute float aPhase;
uniform float pr; uniform float reach; uniform float time; varying vec3 vColour;
uniform float radius; uniform float armWind; uniform float unwound; uniform float formed; uniform float formedEdge; uniform float front;
void main(){ float twinkle = 0.925 + 0.075 * sin(time * (0.5 + aPhase * 1.3) + aPhase * 6.28);
  // While the galaxy forms (the moment of promotion): the points show out to formed galaxy radii, brighter and larger
  // at that front, and the arms' winding is undone by unwound (1: straight spokes) so they wind up as it comes to 0.
  float rho = length(position.xz) / radius;
  float shown = 1.0 - smoothstep(formed - formedEdge, formed, rho);
  float edgeAt = (rho - formed + formedEdge * 0.5) / (formedEdge * 0.5);
  float lip = front * exp(-edgeAt * edgeAt);
  float turn = -unwound * armWind * rho; float c = cos(turn); float s = sin(turn);
  vec3 spot = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c);
  vColour = aColour * twinkle * shown * (1.0 + 1.6 * lip); vec4 mv = modelViewMatrix * vec4(spot, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0 * clamp(aSize * 0.72 * sqrt(reach / max(-mv.z, 0.0001)), 0.4, 2.4) * pr * (1.0 + 0.6 * lip); }`;
const SPIRAL_FRAGMENT = /* glsl */ `uniform float opacity; varying vec3 vColour;
void main(){ float d = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.38, 0.5, d)) * opacity; gl_FragColor = vec4(vColour * a, 1.0); }`;

const premultipliedAdd = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  transparent: true,
  depthWrite: false,
} as const;

function makePoints(subject: GalaxySubject, pixelRatio: number, spiral: SpiralPoints, brightness = 1) {
  const count = spiral.sizes.length;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count * 3; index += 1) positions[index] = spiral.positions[index]! * subject.scale.radius;
  const palette = SPIRAL_COLOURS.map((hex) => hexToUnit(hex));
  const colours = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const random = seededRandom(`twinkle:${subject.name}`);
  for (let index = 0; index < count; index += 1) {
    const [red, green, blue] = palette[spiral.colours[index]!]!;
    // Plain starlight a little brighter than the warm and pink ones, as the prototype's alphas have it.
    const glow = (spiral.colours[index] === 0 ? 0.85 : 0.75) * brightness;
    colours.set([red * glow, green * glow, blue * glow], index * 3);
    phases[index] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(spiral.sizes, 1));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const uniforms = {
    pr: { value: pixelRatio },
    reach: { value: 1 },
    opacity: { value: 1 },
    time: { value: 0 },
    radius: { value: subject.scale.radius },
    armWind: { value: subject.shape.wind },
    // At rest the galaxy is whole: formed out past its rim, its arms wound, no bright front.
    unwound: { value: 0 },
    formed: { value: 10 },
    formedEdge: { value: FRONT_EDGE },
    front: { value: 0 },
  };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: SPIRAL_VERTEX,
      fragmentShader: SPIRAL_FRAGMENT,
      uniforms,
      ...premultipliedAdd,
    }),
  );
  points.layers.set(BACKGROUND_LAYER);
  return { points, uniforms };
}

function makeHaze(subject: GalaxySubject) {
  const texture = pixelTexture(galaxyHaze(subject.shape));
  texture.wrapS = THREE.ClampToEdgeWrapping;
  const side = 2 * HAZE_REACH * subject.scale.radius;
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, ...premultipliedAdd });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(side, side), material);
  // The plane is drawn in x and y; lying flat it is in x and z, with the picture's top row at +z.
  mesh.rotation.x = -Math.PI / 2;
  mesh.layers.set(BACKGROUND_LAYER);
  return { mesh, material, texture };
}

function makeHole() {
  const uniforms = {
    quad: { value: QUAD_RADII },
    axis: { value: new THREE.Vector2(0, 1) },
    axisLength: { value: 0.8 },
    spin: { value: 1 },
    pxPerRadius: { value: 10 },
    time: { value: 0 },
    motion: { value: 1 },
    alpha: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: BLACK_HOLE_VERTEX,
      fragmentShader: BLACK_HOLE_FRAGMENT,
      uniforms,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** The materials of a built system that light its planets from a sun at a point in the world. */
function sunUniforms(root: THREE.Object3D): THREE.IUniform<THREE.Vector3>[] {
  const found: THREE.IUniform<THREE.Vector3>[] = [];
  root.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    const sun = material?.uniforms?.['sun'];
    if (sun?.value instanceof THREE.Vector3) found.push(sun as THREE.IUniform<THREE.Vector3>);
  });
  return found;
}

/** A solar system built with a haze range of its own, so it can be stepped back without touching any other. */
export interface FadingSystem {
  readonly definition: SpaceSystemDefinition;
  readonly built: SystemBuild;
  readonly fade: SystemFade;
}

/** Builds `definition` into `parent` with a haze range of its own (`system-fade.ts`). */
export function buildFading(
  context: SceneContext,
  definition: SpaceSystemDefinition,
  parent: THREE.Object3D,
): FadingSystem {
  const fog = new THREE.Vector2(1e9, 2e9);
  const built = buildSystem(definition, { ...context, fog }, undefined);
  parent.add(built.built.object);
  return { definition, built, fade: systemFade(built.built.object, fog) };
}

/**
 * Builds a galaxy. `context` is the scene context its stars are built with (its textures are the caller's to free);
 * `pixelRatio` sizes the spiral's points. The caller adds `root` to its scene.
 */
export function createGalaxyScene(subject: GalaxySubject, context: SceneContext, pixelRatio: number): GalaxyScene {
  const root = new THREE.Group();
  // The galaxy: leant toward the camera as a whole, its disc turned inside that.
  const lean = leanFor(subject.shape.tilt);
  const galaxy = new THREE.Group();
  galaxy.position.set(subject.centre.x, 0, subject.centre.z);
  galaxy.rotation.x = lean;
  const disc = new THREE.Group();
  galaxy.add(disc);
  root.add(galaxy);
  const spiral = makePoints(subject, pixelRatio, spiralPoints(subject.name, subject.shape));
  disc.add(spiral.points);
  // The crowded middle: the stars the hole's lens bends into arcs when you are close to it.
  const core = makePoints(subject, pixelRatio, corePoints(subject.name), CORE_BRIGHTNESS);
  disc.add(core.points);
  const haze = makeHaze(subject);
  disc.add(haze.mesh);
  const stars = subject.stars.map((definition, ordinal) => {
    const slot = starSlot(ordinal, subject.shape);
    const holder = new THREE.Group();
    const place = new THREE.Vector3(slot.x, slot.y, slot.z).multiplyScalar(subject.scale.radius);
    holder.position.copy(place);
    holder.scale.setScalar(subject.scale.starScale);
    disc.add(holder);
    const system = buildFading(context, { ...definition, position: { x: 0, z: 0 } }, holder);
    return { ...system, holder, place, suns: sunUniforms(holder) };
  });
  // The star it was, built only where the moment of promotion is played, on the disc's own plane at its middle.
  let former =
    subject.before === undefined ? null : buildFading(context, { ...subject.before, position: { x: 0, z: 0 } }, disc);
  const formerSuns = former === null ? [] : sunUniforms(former.built.built.object);
  /** The moment has moved the stars off their slots, so a frame without it puts them back. */
  let posed = false;
  /** What lights each star and planet in full, by id. */
  const lighters = new Map<string, (share: number) => void>();
  for (const star of stars) for (const [id, lighter] of star.built.lights) lighters.set(id, lighter);
  const hole = makeHole();
  hole.mesh.position.set(subject.centre.x, 0, subject.centre.z);
  root.add(hole.mesh);

  const centre = new THREE.Vector3(subject.centre.x, 0, subject.centre.z);
  const normal = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
  const point = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const at = new THREE.Vector3();
  const planetAt = new THREE.Vector3();
  const away = new THREE.Vector3();

  /**
   * The star it was, for this frame of the moment: its sun drawn in and flashing, its flat haze fading, and each planet
   * where the moment has it (it orbits, then slides, then is gone as its star takes its place) with the glow of its
   * ignition. Hidden once the moment is over.
   */
  const poseFormer = (moment: MomentState | undefined, t: number): void => {
    if (former === null) return;
    const shown = moment !== undefined && !moment.done;
    former.built.built.object.visible = shown;
    if (!shown) return;
    // The sun's own scale first, so the tick that follows draws it at the new size.
    const body = Math.max(moment.sun.body, 0.02);
    former.built.sun.setCloseUp(moment.sun.bloom / body, moment.sun.glow / body, moment.sun.body);
    former.built.sun.object.visible = moment.sun.body > 0.004 || moment.sun.bloom > 0.01;
    former.built.setHaze(moment.sun.haze);
    former.built.built.tick(t);
    for (const [ordinal, planet] of former.built.bodies.entries()) {
      const forming = moment.stars[ordinal];
      planet.object.visible = forming !== undefined && forming.planet > 0.01;
      if (forming === undefined) continue;
      // The moment says where the planet is on the disc's plane; its pivot has turned by its orbit, so ask it in its own.
      const pivotTurn = planet.object.parent?.rotation.y ?? 0;
      const cos = Math.cos(pivotTurn);
      const sin = Math.sin(pivotTurn);
      planet.object.position.set(forming.x * cos - forming.z * sin, forming.y, forming.x * sin + forming.z * cos);
      const glow = former.built.picks.get(planet.id);
      if (glow === undefined) continue;
      glow.visible = forming.glow > 0.01;
      glow.material.opacity = 0.95 * forming.glow;
      glow.scale.setScalar(planet.radius * (5 + 10 * forming.glow));
    }
    former.built.built.object.getWorldPosition(at);
    for (const sun of formerSuns) sun.value.copy(at);
  };

  return {
    root,
    setVisible(visible) {
      root.visible = visible;
    },
    endMoment() {
      if (former === null) return;
      former.built.built.object.removeFromParent();
      former.built.built.object.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((each) => each.dispose());
        else material?.dispose();
      });
      former = null;
      formerSuns.length = 0;
    },
    light(id, share) {
      lighters.get(id)?.(share);
    },
    update(frame, camera, size) {
      const focal = focalOf(size);
      /** Layout points of a world point, and its depth in front of the camera. */
      const project = (where: THREE.Vector3): { x: number; y: number; depth: number } => {
        const depth = -seen.copy(where).applyMatrix4(camera.matrixWorldInverse).z;
        point.copy(where).project(camera);
        return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, depth };
      };
      const shown = frame.share ?? 1;
      const { moment } = frame;
      disc.rotation.y = frame.turn;
      // The star it was lies flat; the galaxy leans into its tilt as the moment goes.
      const leant = moment === undefined ? lean : lean * moment.lean;
      galaxy.rotation.x = leant;
      normal.set(0, Math.cos(leant), Math.sin(leant));
      root.updateMatrixWorld(true);

      const galaxyDepth = camera.position.distanceTo(centre);
      const galaxyPx = (focal * subject.scale.radius) / galaxyDepth;
      const holePx =
        Math.max(HOLE_FLOOR_PX, (focal * HOLE_SHARE * subject.scale.radius) / galaxyDepth) *
        (moment === undefined ? 1 : moment.hole.size);
      const base = galaxyLook({
        distance: frame.distance,
        galaxyPx,
        holePx,
        distances: frame.distances,
        ...(moment === undefined ? {} : { shares: moment.look }),
      });
      const look: GalaxyLook =
        shown >= 1
          ? base
          : {
              ...base,
              haze: base.haze * shown,
              points: base.points * shown,
              hole: base.hole * shown,
              stars: base.stars * shown,
              starNames: base.starNames * shown,
              heartName: base.heartName * shown,
              galaxyName: base.galaxyName * shown,
            };

      haze.material.color.setScalar(look.haze);
      haze.mesh.scale.setScalar(moment === undefined ? 1 : moment.gas.hazeReach);
      // While the moment plays the glow, the points and the hole are drawn from its first frame, at no strength, so their
      // shaders are ready when they come in rather than costing a long frame in the middle of it.
      const momentOn = moment !== undefined && !moment.done;
      haze.mesh.visible = momentOn || look.haze > 0.002;
      for (const points of [spiral, core]) {
        points.uniforms.opacity.value = look.points;
        points.uniforms.reach.value = frame.distance;
        points.uniforms.time.value = frame.motion ? frame.t : 0;
        points.uniforms.formed.value = moment === undefined ? 10 : moment.gas.reach;
        points.uniforms.unwound.value = moment === undefined ? 0 : moment.gas.unwind;
        points.uniforms.front.value = moment === undefined ? 0 : moment.gas.front;
        points.points.visible = momentOn || look.points > 0.002;
      }
      poseFormer(moment, frame.t);
      for (const [ordinal, star] of stars.entries()) {
        const near = frame.dayside?.star === ordinal ? frame.dayside.share : 0;
        const forming = moment?.stars[ordinal];
        if (forming !== undefined) {
          star.holder.position.set(forming.x, forming.y, forming.z);
          star.holder.scale.setScalar(Math.max(subject.scale.starScale * forming.star, 1e-5));
        } else if (posed) {
          star.holder.position.copy(star.place);
          star.holder.scale.setScalar(subject.scale.starScale);
        }
        // A new star flares: its bloom and its glow swell past their resting size and settle.
        const flare = forming?.flare ?? 1;
        star.built.sun.setCloseUp(
          (1 - 0.85 * near) * flare,
          (1 - 0.85 * near) * (1 + (flare - 1) * 0.5),
          1 - smooth(0.3, 1, near),
        );
        star.holder.visible = look.stars > 0.02 && (forming === undefined || forming.star > 0.004);
        star.built.built.tick(frame.t);
        const toGround = smooth(
          Math.log(frame.distances.planet),
          Math.log(frame.distances.ground),
          Math.log(frame.distance),
        );
        for (const [index, body] of star.built.bodies.entries()) {
          const landing = near > 0 && frame.dayside?.index === index ? toGround : 0;
          body.planet.setAtmosphere(1.15 * (1 - 0.8 * landing));
          body.planet.handOver(
            landing > 0
              ? {
                  ring: { inner: 1.4, outer: 2.4, weight: 0, fade: 1 - landing, turnTo: STILL },
                  moon: { weight: 0, fade: 1 - landing, target: body.object.position, shrinkTo: 1 },
                }
              : null,
          );
        }
        star.holder.getWorldPosition(at);
        for (const light of star.suns) light.value.copy(at);
        star.fade.set(look.stars, camera.position.distanceTo(at));
        star.built.setHaze(look.stars);
      }
      posed = moment !== undefined;

      // The black hole: never smaller than its floor, fading in as the galaxy grows past 60 points.
      const holeWorld = (holePx * galaxyDepth) / focal;
      hole.mesh.visible = momentOn || look.hole > 0.01;
      hole.mesh.quaternion.copy(camera.quaternion);
      hole.mesh.scale.setScalar(QUAD_RADII * holeWorld);
      const middle = project(centre);
      const tip = project(away.copy(centre).addScaledVector(normal, holeWorld));
      const axisX = tip.x - middle.x;
      const axisY = middle.y - tip.y;
      const axisLength = Math.hypot(axisX, axisY);
      hole.uniforms.axis.value.set(axisX / (axisLength || 1), axisY / (axisLength || 1));
      hole.uniforms.axisLength.value = Math.min(1, axisLength / holePx);
      hole.uniforms.pxPerRadius.value = holePx;
      hole.uniforms.time.value = frame.t;
      hole.uniforms.motion.value = frame.motion ? 1 : 0;
      hole.uniforms.alpha.value = look.hole;

      // One lens, the hole's: the deep field, the spiral and the crowded middle behind it bend; nothing drawn over them does. Its
      // group is its shadow, and the Einstein ring lies just outside it (`HOLE_EINSTEIN` shadows out), so the sky is pulled into
      // arcs round the shadow and brightens there into a ring.
      const lensShare = look.hole * smooth(8, 14, holePx) * (1 - smooth(380, 460, holePx));
      const lens: Lens | null =
        lensShare > 0 && middle.depth > 0
          ? { x: middle.x, y: middle.y, radius: holePx, einstein: HOLE_EINSTEIN * holePx * lensShare, ring: lensShare }
          : null;

      const placeOf = (object: THREE.Object3D, radius: number): PlaceOnScreen => {
        object.getWorldPosition(at);
        const placed = project(at);
        const worldRadius = radius * object.getWorldScale(planetAt).x;
        return {
          x: placed.x,
          y: placed.y,
          radiusPx: (focal * worldRadius) / Math.max(placed.depth, 1e-9),
          visible: placed.depth > 0,
        };
      };
      return {
        look,
        galaxy: { x: middle.x, y: middle.y, radiusPx: galaxyPx, visible: middle.depth > 0 },
        heart: { x: middle.x, y: middle.y, radiusPx: holePx, visible: middle.depth > 0 },
        lens,
        disc: {
          axisX: axisX / (axisLength || 1),
          axisY: -axisY / (axisLength || 1),
          axisLength: hole.uniforms.axisLength.value,
        },
        stars: stars.map((star) => {
          const sunAnchor = star.built.anchors.find((anchor) => anchor.kind === 'system');
          return {
            id: star.definition.id,
            name: star.definition.name,
            sun:
              sunAnchor === undefined
                ? { x: 0, y: 0, radiusPx: 0, visible: false }
                : placeOf(sunAnchor.object, sunAnchor.radius),
            planets: star.built.anchors.flatMap((anchor) =>
              anchor.kind === 'planet'
                ? [{ id: anchor.id, name: anchor.name, ...placeOf(anchor.object, anchor.radius) }]
                : [],
            ),
          };
        }),
      };
    },
    dispose() {
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((each) => each.dispose());
        else material?.dispose();
      });
      haze.texture.dispose();
    },
  };
}
