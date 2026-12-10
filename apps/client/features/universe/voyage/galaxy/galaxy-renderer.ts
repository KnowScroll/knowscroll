/**
 * A galaxy and its cluster, drawn (#928, session 1: the developer gallery only; loaded on demand by
 * `load-galaxy-renderer.ts`, so three.js stays out of every other bundle). The scene is made once: the cluster's
 * ordinary stars where the layout puts them, and the galaxy at its star's old place, inside that star's reach:
 *
 * - the spiral's 3,600 points and its glow (made once), on the background layer, so the black hole's lens bends them
 *   as it bends the deep sky behind;
 * - its stars, each an ordinary solar system (`buildSystem`) drawn `starScale` of its size on its arm slot, never bent;
 * - the black hole at the middle, one square facing the camera with its own shader (`black-hole-shader.ts`), and one
 *   lens round it through the trial's sky pass (`sky-pass.ts`), so only the background bends.
 *
 * Each frame is a pure function of what it is handed: the time, the camera, how far the galaxy has turned.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { FIELD_OF_VIEW } from '../../space/camera-rig';
import { clamp, hexToUnit, lerp, seededRandom, smooth } from '../../space/paint';
import { buildSystem, createSceneContext } from '../../space/scene/build-scene';
import { BACKGROUND_LAYER } from '../../space/scene/sky';
import { pixelTexture } from '../../space/scene/context';
import type { SpaceSystemDefinition } from '../../space/space-definition';
import type { SpaceSurface } from '../../space/space-surface';
import { EINSTEIN_SHARE, type Lens } from '../sky-lens';
import { createSkyPass } from '../sky-pass';
import { focalOf, type ViewSize } from '../voyage-chains';
import { BLACK_HOLE_FRAGMENT, BLACK_HOLE_VERTEX, QUAD_RADII } from './black-hole-shader';
import { galaxyHaze, HAZE_REACH } from './galaxy-haze';
import { SPIRAL_COLOURS, spiralPoints, starSlot, type GalaxyShape } from './galaxy-shape';
import { HOLE_FLOOR_PX, HOLE_SHARE, leanFor, type GalaxyDistances, type GalaxyScale } from './galaxy-stops';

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
  /** Scene time, seconds: planets' orbits, the suns' pulse, the hole's knots. */
  readonly t: number;
  /** False under reduced motion: the knots and the jets hold still. */
  readonly motion: boolean;
  readonly focus: Vec3;
  readonly distance: number;
  /** Where on the view's height the focus is held (`STOPS[stop].heldAt`). */
  readonly heldAt: number;
  /** How far the galaxy has turned about its axis, radians. */
  readonly turn: number;
  readonly distances: GalaxyDistances;
}

/** A named place on screen, in layout points, for its button. */
export interface GalaxyAnchor {
  readonly id: string;
  readonly name: string;
  readonly kind: 'galaxy' | 'heart' | 'star' | 'neighbour';
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  /** In front of the camera and shown enough to be named. */
  readonly visible: boolean;
}

/** What the frame drew, for the buttons over it and the gallery's readout. */
export interface GalaxyDrawn {
  readonly anchors: readonly GalaxyAnchor[];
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

/** The camera looks down at the map's plane from 30 degrees (`voyage-view.ts`). */
const VIEW_ELEVATION = Math.PI / 6;
const VIEW_DIRECTION = new THREE.Vector3(0, Math.sin(VIEW_ELEVATION), Math.cos(VIEW_ELEVATION));
const SKY_POINTS = 3000;

const SKY_VERTEX = /* glsl */ `attribute float aSize; attribute float aGlow; uniform float far; uniform float pr; varying float vGlow;
void main(){ vGlow = aGlow; vec3 d = mat3(viewMatrix) * position; gl_Position = projectionMatrix * vec4(d * far, 1.0); gl_PointSize = aSize * pr; }`;
const SKY_FRAGMENT = /* glsl */ `varying float vGlow;
void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, d) * vGlow; gl_FragColor = vec4(vec3(1.0, 0.99, 0.95) * a, 1.0); }`;

/** The spiral's points: a speck each, never smaller than 0.4 of a point nor larger than 2.4 in radius (`points`). */
const SPIRAL_VERTEX = /* glsl */ `attribute float aSize; attribute vec3 aColour; uniform float pr; uniform float reach; varying vec3 vColour;
void main(){ vColour = aColour; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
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

function makeSky(pixelRatio: number): { points: THREE.Points; far: THREE.IUniform } {
  const random = seededRandom('galaxy-gallery-sky');
  const positions = new Float32Array(SKY_POINTS * 3);
  const sizes = new Float32Array(SKY_POINTS);
  const glows = new Float32Array(SKY_POINTS);
  for (let index = 0; index < SKY_POINTS; index += 1) {
    const up = random() * 2 - 1;
    const around = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - up * up);
    positions.set([ring * Math.cos(around), up, ring * Math.sin(around)], index * 3);
    sizes[index] = 1 + Math.pow(random(), 3) * 2.2;
    glows[index] = 0.2 + random() * 0.6;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));
  const far = { value: 1000 };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: { far, pr: { value: pixelRatio } },
      ...premultipliedAdd,
      depthTest: false,
    }),
  );
  points.frustumCulled = false;
  points.layers.set(BACKGROUND_LAYER);
  return { points, far };
}

function makeSpiral(world: GalaxyWorld, pixelRatio: number) {
  const spiral = spiralPoints(world.name, world.shape);
  const count = spiral.sizes.length;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count * 3; index += 1) positions[index] = spiral.positions[index]! * world.scale.radius;
  const palette = SPIRAL_COLOURS.map((hex) => hexToUnit(hex));
  const colours = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const [red, green, blue] = palette[spiral.colours[index]!]!;
    // Plain starlight a little brighter than the warm and pink ones, as the prototype's alphas have it.
    const glow = spiral.colours[index] === 0 ? 0.85 : 0.75;
    colours.set([red * glow, green * glow, blue * glow], index * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(spiral.sizes, 1));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
  const uniforms = { pr: { value: pixelRatio }, reach: { value: 1 }, opacity: { value: 1 } };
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
  return { points, uniforms, count };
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

  // Far beyond anything here, so nothing melts into the sky colour.
  const { context, textures } = createSceneContext([1e6, 2e6], surface.pixelRatio);
  const scene = new THREE.Scene();
  // The camera sees layer 0 only; the sky pass draws the background layer on its own, bent.
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, size.width / size.height, 0.01, 1000);
  const skyPass = createSkyPass();

  const sky = makeSky(surface.pixelRatio);
  scene.add(sky.points);

  const neighbours = world.neighbours.map((definition) => {
    const built = buildSystem(definition, context, undefined);
    scene.add(built.built.object);
    return { definition, built };
  });

  // The galaxy: leant toward the camera as a whole, its disc turned inside that.
  const lean = leanFor(world.shape.tilt);
  const galaxy = new THREE.Group();
  galaxy.position.set(world.centre.x, 0, world.centre.z);
  galaxy.rotation.x = lean;
  const disc = new THREE.Group();
  galaxy.add(disc);
  scene.add(galaxy);
  const spiral = makeSpiral(world, surface.pixelRatio);
  disc.add(spiral.points);
  const haze = makeHaze(world);
  disc.add(haze.mesh);
  const stars = world.stars.map((definition, ordinal) => {
    const slot = starSlot(ordinal, world.shape);
    const holder = new THREE.Group();
    holder.position.set(slot.x * world.scale.radius, slot.y * world.scale.radius, slot.z * world.scale.radius);
    holder.scale.setScalar(world.scale.starScale);
    const built = buildSystem({ ...definition, position: { x: 0, z: 0 } }, context, undefined);
    holder.add(built.built.object);
    disc.add(holder);
    return { definition, holder, built, suns: sunUniforms(holder) };
  });
  const hole = makeHole();
  hole.mesh.position.set(world.centre.x, 0, world.centre.z);
  scene.add(hole.mesh);

  const centre = new THREE.Vector3(world.centre.x, 0, world.centre.z);
  const normal = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
  const point = new THREE.Vector3();
  const sunAt = new THREE.Vector3();

  /** Layout points of a world point, and its depth in front of the camera. */
  const project = (at: THREE.Vector3): { x: number; y: number; depth: number } => {
    const depth = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
    point.copy(at).project(camera);
    return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, depth };
  };

  return {
    draw(frame) {
      const focal = focalOf(size);
      const focus = new THREE.Vector3(...frame.focus);
      camera.position.copy(focus).addScaledVector(VIEW_DIRECTION, frame.distance);
      camera.near = frame.distance * 0.01;
      camera.far = frame.distance * 400 + 400;
      camera.aspect = size.width / size.height;
      // Hold the focus above the middle, as every stop of the ladder does.
      camera.setViewOffset(size.width, size.height, 0, (0.5 - frame.heldAt) * size.height, size.width, size.height);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      sky.far.value = camera.far * 0.5;

      context.time.value = frame.t;
      disc.rotation.y = frame.turn;
      scene.updateMatrixWorld();
      for (const { built } of neighbours) built.built.tick(frame.t);

      // How big the galaxy is on screen decides what of it shows (the prototype's windows, map section 2.3).
      const galaxyDepth = camera.position.distanceTo(centre);
      const galaxyPx = (focal * world.scale.radius) / galaxyDepth;
      const { star: starStop, galaxy: galaxyStop } = frame.distances;
      haze.material.color.setScalar(
        (1 - smooth(900, 7000, galaxyPx)) *
          smooth(0.5, 2, galaxyPx) *
          lerp(0.3, 1, smooth(starStop * 3, galaxyStop * 0.5, frame.distance)),
      );
      spiral.uniforms.opacity.value = galaxyPx < 60000 ? lerp(0.6, 1, smooth(24, 50, galaxyPx)) : 0;
      spiral.uniforms.reach.value = frame.distance;
      const starsShown = 1 - smooth(galaxyStop * 1.6, galaxyStop * 4, frame.distance);
      for (const star of stars) {
        star.holder.visible = starsShown > 0.02;
        star.built.built.tick(frame.t);
        star.holder.getWorldPosition(sunAt);
        for (const sun of star.suns) sun.value.copy(sunAt);
      }

      // The black hole: never smaller than its floor, fading in as the galaxy grows past 60 points.
      const holePx = Math.max(HOLE_FLOOR_PX, (focal * HOLE_SHARE * world.scale.radius) / galaxyDepth);
      const holeShown = smooth(60, 120, galaxyPx);
      const holeWorld = (holePx * galaxyDepth) / focal;
      hole.mesh.visible = holeShown > 0.01;
      hole.mesh.quaternion.copy(camera.quaternion);
      hole.mesh.scale.setScalar(QUAD_RADII * holeWorld);
      const at = project(centre);
      const tip = project(centre.clone().addScaledVector(normal, holeWorld));
      const axisX = tip.x - at.x;
      const axisY = at.y - tip.y;
      const axisLength = Math.hypot(axisX, axisY);
      hole.uniforms.axis.value.set(axisX / (axisLength || 1), axisY / (axisLength || 1));
      hole.uniforms.axisLength.value = clamp(axisLength / holePx);
      hole.uniforms.pxPerRadius.value = holePx;
      hole.uniforms.time.value = frame.t;
      hole.uniforms.motion.value = frame.motion ? 1 : 0;
      hole.uniforms.alpha.value = holeShown;

      // One lens, the hole's: the sky and the spiral behind it bend; nothing drawn over them does.
      const lensRadius = holePx * 2.4;
      const lensShare = holeShown * smooth(8, 14, holePx) * (1 - smooth(380, 460, holePx));
      const lenses: Lens[] =
        lensShare > 0 && at.depth > 0
          ? [{ x: at.x, y: at.y, radius: lensRadius, einstein: EINSTEIN_SHARE * lensRadius * lensShare }]
          : [];
      renderer.info.reset();
      renderer.info.autoReset = false;
      skyPass.draw(renderer, { scene, camera }, lenses, size);
      renderer.info.autoReset = true;
      surface.present?.();

      const anchors: GalaxyAnchor[] = [
        { id: 'galaxy', name: world.name, kind: 'galaxy', x: at.x, y: at.y, radiusPx: galaxyPx, visible: at.depth > 0 },
        {
          id: 'heart',
          name: `The heart of ${world.name}`,
          kind: 'heart',
          x: at.x,
          y: at.y,
          radiusPx: holePx,
          visible: at.depth > 0 && holeShown > 0.5,
        },
      ];
      for (const star of stars) {
        star.holder.getWorldPosition(sunAt);
        const placed = project(sunAt);
        anchors.push({
          id: star.definition.id,
          name: star.definition.name,
          kind: 'star',
          x: placed.x,
          y: placed.y,
          radiusPx: (focal * star.definition.sunRadius * world.scale.starScale) / Math.max(placed.depth, 1e-6),
          visible: placed.depth > 0 && starsShown > 0.5,
        });
      }
      for (const { definition } of neighbours) {
        const placed = project(new THREE.Vector3(definition.position.x, 0, definition.position.z));
        anchors.push({
          id: definition.id,
          name: definition.name,
          kind: 'neighbour',
          x: placed.x,
          y: placed.y,
          radiusPx: (focal * definition.sunRadius) / Math.max(placed.depth, 1e-6),
          visible: placed.depth > 0,
        });
      }
      return {
        anchors,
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
