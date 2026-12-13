/**
 * A galaxy and its cluster, drawn (#928: the developer gallery only; loaded on demand by `load-galaxy-renderer.ts`, so
 * three.js stays out of every other bundle). The scene is made once: the cluster's ordinary stars where the layout puts
 * them, and the galaxy at its star's old place, inside that star's reach:
 *
 * - the deep field: the trial's star boxes (`sky-boxes.ts`, driven by `star-boxes.ts` as the voyage drives them), so the
 *   sky behind slides by depth as the camera moves and streaks in a fast flight;
 * - the spiral's 3,600 points (each twinkling a little, as the trial's stars do), the crowded middle's 1,100 and its glow,
 *   made once, on the background layer, so the black hole's lens bends them with the deep field;
 * - its stars, each an ordinary solar system (`buildSystem`) drawn `starScale` of its size on its arm slot, never bent;
 * - the black hole at the middle, one square facing the camera with its own shader (`black-hole-shader.ts`), and one
 *   lens round it through the trial's sky pass (`sky-pass.ts`), so only the background bends.
 *
 * What shows at each distance is `galaxy-look.ts`'s. Each frame is a pure function of what it is handed.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { FIELD_OF_VIEW } from '../../space/camera-rig';
import { hexToUnit, seededRandom } from '../../space/paint';
import { buildSystem, createSceneContext, type SystemBuild } from '../../space/scene/build-scene';
import { pixelTexture } from '../../space/scene/context';
import { addStarBoxes } from '../../space/scene/sky-boxes';
import { BACKGROUND_LAYER } from '../../space/scene/sky';
import type { SpaceSystemDefinition } from '../../space/space-definition';
import type { SpaceSurface } from '../../space/space-surface';
import { CLUSTER_RADIUS } from '../groups/group-layout';
import type { Lens } from '../sky-lens';
import { createSkyPass } from '../sky-pass';
import { createStarBoxes } from '../star-boxes';
import { focalOf, type ViewSize } from '../voyage-chains';
import { planetDirection } from '../voyage-view';
import { smooth } from '../../space/paint';
import { BLACK_HOLE_FRAGMENT, BLACK_HOLE_VERTEX, QUAD_RADII } from './black-hole-shader';
import { galaxyHaze, HAZE_REACH } from './galaxy-haze';
import { galaxyLook, type GalaxyLook } from './galaxy-look';
import {
  corePoints,
  SPIRAL_COLOURS,
  spiralPoints,
  starSlot,
  type GalaxyShape,
  type SpiralPoints,
} from './galaxy-shape';
import { HOLE_FLOOR_PX, HOLE_SHARE, leanFor, type GalaxyDistances, type GalaxyScale } from './galaxy-stops';
import { systemFade, type SystemFade } from './system-fade';

/** What is drawn: the galaxy, its stars and the cluster round it. */
export interface GalaxyWorld {
  readonly name: string;
  readonly shape: GalaxyShape;
  readonly scale: GalaxyScale;
  readonly centre: { readonly x: number; readonly z: number };
  readonly stars: readonly SpaceSystemDefinition[];
  readonly neighbours: readonly SpaceSystemDefinition[];
}

/** One frame. */
export interface GalaxyFrame {
  /** Scene time, seconds: planets' orbits, the suns' pulse, the hole's knots, the points' twinkle. */
  readonly t: number;
  /** Seconds since the frame before (0 for a still drawn again). */
  readonly dt: number;
  /** False under reduced motion: nothing moves by itself, and the deep field never streaks. */
  readonly motion: boolean;
  /** A flight is under way: the deep field moves with the camera, not with what it looks at. */
  readonly flying: boolean;
  readonly focus: Vec3;
  readonly distance: number;
  /** Where on the view's height the focus is held (`STOPS[stop].heldAt`). */
  readonly heldAt: number;
  /** How far the galaxy has turned about its axis, radians. */
  readonly turn: number;
  readonly distances: GalaxyDistances;
  /**
   * Near a planet the camera turns toward its day side, as the voyage's does (`planetDirection`), by `share` (0 at its
   * star's stop, 1 at the planet's), so its sun never stands between the camera and the planet; and that star's sun
   * shrinks away as the voyage's does at a planet (`planet-close-up.ts`: its glows to 0.15, the sun gone once the planet
   * is near). Going on down to the ground, the planet's air thins and its moon fades, as the voyage hands them over.
   */
  readonly dayside?: {
    readonly star: number;
    /** The planet's index in its star. */
    readonly index: number;
    readonly planet: Vec3;
    readonly sun: Vec3;
    readonly share: number;
  };
}

/** A named place on screen, in layout points, for its button. */
export interface GalaxyAnchor {
  readonly id: string;
  readonly name: string;
  readonly kind: 'galaxy' | 'heart' | 'star' | 'planet' | 'neighbour';
  /** The star a planet goes round (its id); absent for anything else. */
  readonly starId?: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  /** In front of the camera. */
  readonly visible: boolean;
}

/**
 * How the black hole's disc is turned on the screen: its axis as a unit direction (y down, toward the camera's side of
 * the disc) and how much of the axis shows (0 face on, 1 edge on). The fall draws its matter in the disc's plane.
 */
export interface GalaxyDisc {
  readonly axisX: number;
  readonly axisY: number;
  readonly axisLength: number;
}

/** What the frame drew, for the buttons over it and the gallery's readout. */
export interface GalaxyDrawn {
  readonly anchors: readonly GalaxyAnchor[];
  readonly disc: GalaxyDisc;
  readonly look: GalaxyLook;
  readonly calls: number;
  readonly triangles: number;
  readonly points: number;
  readonly textures: number;
}

export interface GalaxyRenderer {
  draw(frame: GalaxyFrame): GalaxyDrawn;
  resize(width: number, height: number): void;
  dispose(options?: { releaseContext?: boolean }): void;
}

/** The hole's Einstein radius, in shadow radii: just outside the shadow, so the sky it shows between them is turned over. */
const HOLE_EINSTEIN = 1.28;
/** The crowded middle's stars are this much dimmer than the spiral's, so they never drown the hole's disc. */
const CORE_BRIGHTNESS = 0.62;
/** No turn: a ring handed over keeps its own tilt. */
const STILL = new THREE.Quaternion();
/** The camera looks down at the map's plane from 30 degrees (`voyage-view.ts`). */
const VIEW_ELEVATION = Math.PI / 6;
const VIEW_DIRECTION = new THREE.Vector3(0, Math.sin(VIEW_ELEVATION), Math.cos(VIEW_ELEVATION));
/** The cluster the star boxes dim from: the whole universe stop of the boxes is a cluster's, as at a cluster stop. */
const BOX_UNIVERSE = {
  kind: 'universe',
  center: { x: 0, z: 0 },
  halfWidth: CLUSTER_RADIUS,
  halfDepth: CLUSTER_RADIUS,
} as const;

/**
 * The spiral's points: a speck each, never smaller than 0.4 of a point nor larger than 2.4 in radius (the prototype's
 * `points`), twinkling between 0.85 and 1 at its own pace (the trial's stars twinkle; the prototype's are still).
 */
const SPIRAL_VERTEX = /* glsl */ `attribute float aSize; attribute vec3 aColour; attribute float aPhase;
uniform float pr; uniform float reach; uniform float time; varying vec3 vColour;
void main(){ float twinkle = 0.925 + 0.075 * sin(time * (0.5 + aPhase * 1.3) + aPhase * 6.28);
  vColour = aColour * twinkle; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0 * clamp(aSize * 0.72 * sqrt(reach / max(-mv.z, 0.0001)), 0.4, 2.4) * pr; }`;
const SPIRAL_FRAGMENT = /* glsl */ `uniform float opacity; varying vec3 vColour;
void main(){ float d = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.38, 0.5, d)) * opacity; gl_FragColor = vec4(vColour * a, 1.0); }`;

const premultipliedAdd = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  transparent: true,
  depthWrite: false,
} as const;

function makePoints(world: GalaxyWorld, pixelRatio: number, spiral: SpiralPoints, brightness = 1) {
  const count = spiral.sizes.length;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count * 3; index += 1) positions[index] = spiral.positions[index]! * world.scale.radius;
  const palette = SPIRAL_COLOURS.map((hex) => hexToUnit(hex));
  const colours = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const random = seededRandom(`twinkle:${world.name}`);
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
  const uniforms = { pr: { value: pixelRatio }, reach: { value: 1 }, opacity: { value: 1 }, time: { value: 0 } };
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

function makeHaze(world: GalaxyWorld) {
  const texture = pixelTexture(galaxyHaze(world.shape));
  texture.wrapS = THREE.ClampToEdgeWrapping;
  const side = 2 * HAZE_REACH * world.scale.radius;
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
interface FadingSystem {
  readonly definition: SpaceSystemDefinition;
  readonly built: SystemBuild;
  readonly fade: SystemFade;
}

export function createGalaxyRenderer(surface: SpaceSurface, world: GalaxyWorld): GalaxyRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas: surface.canvas as HTMLCanvasElement,
    context: surface.context,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: surface.preserveDrawingBuffer === true,
  });
  renderer.setPixelRatio(surface.pixelRatio);
  renderer.setSize(surface.width, surface.height, false);
  renderer.setClearColor(0x020308, 1);
  let size: ViewSize = { width: surface.width, height: surface.height };

  const { context, textures } = createSceneContext([1e9, 2e9], surface.pixelRatio);
  const scene = new THREE.Scene();
  // The camera sees layer 0 only; the sky pass draws the background layer on its own, bent.
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, size.width / size.height, 0.01, 1000);
  const skyPass = createSkyPass();
  // The hole's Einstein ring program compiles now, not on the first frame that shows it mid-flight.
  skyPass.warm(renderer);
  const boxes = addStarBoxes(scene, context, BACKGROUND_LAYER);
  const boxDriver = createStarBoxes();
  const boxTarget = { driveStars: boxes.set };

  const buildFading = (definition: SpaceSystemDefinition, at: THREE.Object3D): FadingSystem => {
    const fog = new THREE.Vector2(1e9, 2e9);
    const built = buildSystem(definition, { ...context, fog }, undefined);
    at.add(built.built.object);
    return { definition, built, fade: systemFade(built.built.object, fog) };
  };

  const neighbours = world.neighbours.map((definition) => buildFading(definition, scene));

  // The galaxy: leant toward the camera as a whole, its disc turned inside that.
  const lean = leanFor(world.shape.tilt);
  const galaxy = new THREE.Group();
  galaxy.position.set(world.centre.x, 0, world.centre.z);
  galaxy.rotation.x = lean;
  const disc = new THREE.Group();
  galaxy.add(disc);
  scene.add(galaxy);
  const spiral = makePoints(world, surface.pixelRatio, spiralPoints(world.name, world.shape));
  disc.add(spiral.points);
  // The crowded middle: the stars the hole's lens bends into arcs when you are close to it.
  const core = makePoints(world, surface.pixelRatio, corePoints(world.name), CORE_BRIGHTNESS);
  disc.add(core.points);
  const haze = makeHaze(world);
  disc.add(haze.mesh);
  const stars = world.stars.map((definition, ordinal) => {
    const slot = starSlot(ordinal, world.shape);
    const holder = new THREE.Group();
    holder.position.set(slot.x * world.scale.radius, slot.y * world.scale.radius, slot.z * world.scale.radius);
    holder.scale.setScalar(world.scale.starScale);
    disc.add(holder);
    const system = buildFading({ ...definition, position: { x: 0, z: 0 } }, holder);
    return { ...system, holder, suns: sunUniforms(holder) };
  });
  const hole = makeHole();
  hole.mesh.position.set(world.centre.x, 0, world.centre.z);
  scene.add(hole.mesh);

  const centre = new THREE.Vector3(world.centre.x, 0, world.centre.z);
  const normal = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
  const point = new THREE.Vector3();
  const at = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const dayward = new THREE.Vector3();

  /** Layout points of a world point, and its depth in front of the camera. */
  const project = (where: THREE.Vector3): { x: number; y: number; depth: number } => {
    const depth = -where.clone().applyMatrix4(camera.matrixWorldInverse).z;
    point.copy(where).project(camera);
    return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, depth };
  };

  return {
    draw(frame) {
      const focal = focalOf(size);
      const focus = new THREE.Vector3(...frame.focus);
      direction.copy(VIEW_DIRECTION);
      if (frame.dayside !== undefined && frame.dayside.share > 0) {
        planetDirection(new THREE.Vector3(...frame.dayside.planet), new THREE.Vector3(...frame.dayside.sun), dayward);
        direction.lerp(dayward, frame.dayside.share).normalize();
      }
      camera.position.copy(focus).addScaledVector(direction, frame.distance);
      camera.near = frame.distance * 0.01;
      camera.far = frame.distance * 400 + 400;
      camera.aspect = size.width / size.height;
      // Hold the focus above the middle, as every stop of the ladder does.
      camera.setViewOffset(size.width, size.height, 0, (0.5 - frame.heldAt) * size.height, size.width, size.height);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      context.time.value = frame.t;
      disc.rotation.y = frame.turn;
      scene.updateMatrixWorld();

      const galaxyDepth = camera.position.distanceTo(centre);
      const galaxyPx = (focal * world.scale.radius) / galaxyDepth;
      const holePx = Math.max(HOLE_FLOOR_PX, (focal * HOLE_SHARE * world.scale.radius) / galaxyDepth);
      const look = galaxyLook({ distance: frame.distance, galaxyPx, holePx, distances: frame.distances });

      boxDriver.drive(boxTarget, {
        camera: [camera.position.x, camera.position.y, camera.position.z],
        focus: frame.focus,
        distance: frame.distance,
        flying: frame.flying,
        dt: frame.dt,
        size,
        reducedMotion: !frame.motion,
        universe: BOX_UNIVERSE,
      });

      for (const neighbour of neighbours) {
        neighbour.built.built.tick(frame.t);
        const where = neighbour.built.built.object.position;
        neighbour.fade.set(look.neighbours, camera.position.distanceTo(where));
        neighbour.built.setHaze(look.neighbours);
      }

      haze.material.color.setScalar(look.haze);
      for (const points of [spiral, core]) {
        points.uniforms.opacity.value = look.points;
        points.uniforms.reach.value = frame.distance;
        points.uniforms.time.value = frame.motion ? frame.t : 0;
      }
      for (const [ordinal, star] of stars.entries()) {
        const near = frame.dayside?.star === ordinal ? frame.dayside.share : 0;
        star.built.sun.setCloseUp(1 - 0.85 * near, 1 - 0.85 * near, 1 - smooth(0.3, 1, near));
        star.holder.visible = look.stars > 0.02;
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
        for (const sun of star.suns) sun.value.copy(at);
        star.fade.set(look.stars, camera.position.distanceTo(at));
        star.built.setHaze(look.stars);
      }

      // The black hole: never smaller than its floor, fading in as the galaxy grows past 60 points.
      const holeWorld = (holePx * galaxyDepth) / focal;
      hole.mesh.visible = look.hole > 0.01;
      hole.mesh.quaternion.copy(camera.quaternion);
      hole.mesh.scale.setScalar(QUAD_RADII * holeWorld);
      const middle = project(centre);
      const tip = project(centre.clone().addScaledVector(normal, holeWorld));
      const axisX = tip.x - middle.x;
      const axisY = middle.y - tip.y;
      const axisLength = Math.hypot(axisX, axisY);
      hole.uniforms.axis.value.set(axisX / (axisLength || 1), axisY / (axisLength || 1));
      hole.uniforms.axisLength.value = Math.min(1, axisLength / holePx);
      hole.uniforms.pxPerRadius.value = holePx;
      hole.uniforms.time.value = frame.t;
      hole.uniforms.motion.value = frame.motion ? 1 : 0;
      hole.uniforms.alpha.value = look.hole;

      // One lens, the hole's: the deep field, the spiral and the crowded middle behind it bend; nothing drawn over them
      // does. Its group is its shadow, and the Einstein ring lies just outside it (`HOLE_EINSTEIN` shadows out), so the
      // sky is pulled into arcs round the shadow and brightens there into a ring.
      const lensShare = look.hole * smooth(8, 14, holePx) * (1 - smooth(380, 460, holePx));
      const lenses: Lens[] =
        lensShare > 0 && middle.depth > 0
          ? [
              {
                x: middle.x,
                y: middle.y,
                radius: holePx,
                einstein: HOLE_EINSTEIN * holePx * lensShare,
                ring: lensShare,
              },
            ]
          : [];
      renderer.info.autoReset = false;
      renderer.info.reset();
      skyPass.draw(renderer, { scene, camera }, lenses, size);
      renderer.info.autoReset = true;
      surface.present?.();

      const anchors: GalaxyAnchor[] = [
        {
          id: 'galaxy',
          name: world.name,
          kind: 'galaxy',
          x: middle.x,
          y: middle.y,
          radiusPx: galaxyPx,
          visible: middle.depth > 0,
        },
        {
          id: 'heart',
          name: `The heart of ${world.name}`,
          kind: 'heart',
          x: middle.x,
          y: middle.y,
          radiusPx: holePx,
          visible: middle.depth > 0,
        },
      ];
      const pushOf = (
        object: THREE.Object3D,
        radius: number,
        entry: Pick<GalaxyAnchor, 'id' | 'name' | 'kind' | 'starId'>,
      ): void => {
        object.getWorldPosition(at);
        const placed = project(at);
        const worldRadius = radius * object.getWorldScale(point).x;
        anchors.push({
          ...entry,
          x: placed.x,
          y: placed.y,
          radiusPx: (focal * worldRadius) / Math.max(placed.depth, 1e-9),
          visible: placed.depth > 0,
        });
      };
      for (const star of stars)
        for (const anchor of star.built.anchors) {
          if (anchor.kind === 'system')
            pushOf(anchor.object, anchor.radius, { id: star.definition.id, name: star.definition.name, kind: 'star' });
          else if (anchor.kind === 'planet')
            pushOf(anchor.object, anchor.radius, {
              id: anchor.id,
              name: anchor.name,
              kind: 'planet',
              starId: star.definition.id,
            });
        }
      for (const neighbour of neighbours) {
        const sun = neighbour.built.anchors.find((anchor) => anchor.kind === 'system');
        if (sun !== undefined)
          pushOf(sun.object, sun.radius, {
            id: neighbour.definition.id,
            name: neighbour.definition.name,
            kind: 'neighbour',
          });
      }
      return {
        anchors,
        disc: {
          axisX: axisX / (axisLength || 1),
          axisY: -axisY / (axisLength || 1),
          axisLength: hole.uniforms.axisLength.value,
        },
        look,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        points: renderer.info.render.points,
        textures: renderer.info.memory.textures,
      };
    },
    resize(width, height) {
      size = { width, height };
      renderer.setSize(width, height, false);
    },
    dispose(options) {
      skyPass.dispose();
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((each) => each.dispose());
        else material?.dispose();
      });
      haze.texture.dispose();
      for (const texture of textures) texture.dispose();
      renderer.dispose();
      if (options?.releaseContext === true && surface.context === undefined) renderer.forceContextLoss();
    },
  };
}
