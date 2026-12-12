import * as THREE from 'three';
import { seededRandom, TAU } from '../paint';
import type { PlanetGenome } from '../planet-genome';
import { paintPlanet, type PlanetPixels } from '../texture-data';
import {
  additive,
  hazeUniforms,
  SKY_COLOUR,
  unitColour,
  type Built,
  type PaintCache,
  type SceneContext,
} from './context';
import { ATMOSPHERE_FRAGMENT, PLANET_FRAGMENT, RING_FRAGMENT, RING_VERTEX, WORLD_VERTEX } from './shaders';

/** How many painted planets a scene's cache keeps. */
const PAINTED_LIMIT = 64;

/**
 * Painting a planet takes a few milliseconds; the Lately lens and new places rebuild the scene, so the
 * pixels of a planet already painted are kept in the renderer's own cache (a planet is a pure function
 * of its genome). The cache belongs to one renderer and goes with it: nothing outlives the screen.
 */
function paintOnce(genome: PlanetGenome, painted: PaintCache): PlanetPixels {
  const key = [genome.id, genome.type, genome.hueShift, genome.rings, genome.moon].join('|');
  const known = painted.get(key);
  if (known !== undefined) return known;
  const pixels = paintPlanet(genome);
  if (painted.size >= PAINTED_LIMIT) painted.delete(painted.keys().next().value!);
  painted.set(key, pixels);
  return pixels;
}

function surfaceMaterial(
  context: SceneContext,
  map: THREE.Texture,
  sun: THREE.Vector3,
  atmosphere: THREE.Vector3,
  cloudLayer: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WORLD_VERTEX,
    fragmentShader: PLANET_FRAGMENT,
    transparent: cloudLayer,
    depthWrite: !cloudLayer,
    uniforms: {
      map: { value: map },
      sun: { value: sun },
      atmo: { value: atmosphere },
      cloudLayer: { value: cloudLayer ? 1 : 0 },
      ...hazeUniforms(context),
    },
  });
}

function atmosphereShell(radius: number, sun: THREE.Vector3, colour: THREE.Vector3, context: SceneContext): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.32, 40, 20),
    new THREE.ShaderMaterial({
      vertexShader: WORLD_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      ...additive,
      uniforms: {
        color: { value: colour },
        sun: { value: sun },
        strength: { value: 1.15 },
        calm: { value: context.calm ? 1 : 0 },
        fogCol: { value: SKY_COLOUR },
        fogR: { value: context.fog },
      },
    }),
  );
}

/** The ring mesh and the numbers it starts from, so a hand-over can be undone. */
function ringMesh(
  radius: number,
  genome: PlanetGenome,
  strip: THREE.Texture,
  sun: THREE.Vector3,
  planetCentre: THREE.Vector3,
  context: SceneContext,
): THREE.Mesh {
  const inner = radius * 1.4;
  const outer = radius * 2.4;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 96, 1),
    new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        map: { value: strip },
        sun: { value: sun },
        pc: { value: planetCentre },
        pr: { value: radius },
        rIn: { value: inner },
        rOut: { value: outer },
        opacity: { value: 1 },
        ...hazeUniforms(context),
      },
    }),
  );
  ring.rotation.x = -Math.PI / 2 - 0.3;
  ring.rotation.y = genome.tilt * 0.5;
  return ring;
}

function makeMoon(genome: PlanetGenome, radius: number, sunPosition: THREE.Vector3, context: SceneContext): THREE.Mesh {
  const moon = paintOnce(
    { ...genome, id: genome.id + '-moon', type: 'barren', rings: false, moon: false },
    context.paintCache,
  );
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.27, 24, 12),
    surfaceMaterial(context, context.trackTexture(moon.surface), sunPosition, new THREE.Vector3(0.5, 0.45, 0.6), false),
  );
}

/** What "Enter a planet with rings or a moon" asks of a planet on one frame (design 3b). All in world terms. */
export interface PlanetHandover {
  readonly ring: {
    /** Inner and outer radius in planet radii, 1.4 and 2.4 at rest. */
    readonly inner: number;
    readonly outer: number;
    /** 0 keeps the ring's own tilt, 1 lies in the planet view's. */
    readonly weight: number;
    readonly fade: number;
    /** The world orientation of the planet view's ring. */
    readonly turnTo: THREE.Quaternion;
  };
  readonly moon: {
    readonly weight: number;
    readonly fade: number;
    /** Where the planet view's moon is, in the world. */
    readonly target: THREE.Vector3;
    /** The moon's size when it reaches its place, as a share of its own. */
    readonly shrinkTo: number;
  };
}

/** A touched planet's halo is this many of its radii across, and this strong at a full share of light. */
const LIFT_HALO_REACH = 3.6;
const LIFT_HALO_OPACITY = 0.6;

/** A built planet and the few things a camera move may change about it. */
export interface BuiltPlanet extends Built {
  /**
   * Lights the planet by `share`, 0 to 1 (a finger on its name, `voyage/touch-light.ts`): a soft halo round it, drawn
   * behind its disc, so the planet itself is never changed. 0 hides it.
   */
  readonly setLift: (share: number) => void;
  /** The atmosphere rim's strength: 1.15 at rest, easing down as the camera comes close. */
  readonly setAtmosphere: (strength: number) => void;
  /** Turns the 3D ring and moon into the planet view's (or back to their own, with `null`). Call after `tick`. */
  readonly handOver: (handover: PlanetHandover | null) => void;
  readonly hasRing: boolean;
  readonly hasMoon: boolean;
}

/**
 * A painted planet: surface, optional cloud layer, atmosphere rim, optional ring and optional
 * moon. Its spin and its moon's orbit are pure functions of `t`. `sunPosition` is the lit side.
 */
export function makePlanet(
  genome: PlanetGenome,
  radius: number,
  sunPosition: THREE.Vector3,
  context: SceneContext,
): BuiltPlanet {
  const pixels = paintOnce(genome, context.paintCache);
  const atmosphere = unitColour(pixels.atmosphere);
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.rotation.z = genome.tilt;
  group.add(spinner);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 24),
    surfaceMaterial(context, context.trackTexture(pixels.surface), sunPosition, atmosphere, false),
  );
  spinner.add(body);
  let clouds: THREE.Mesh | null = null;
  if (pixels.clouds !== null) {
    clouds = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.03, 40, 20),
      surfaceMaterial(context, context.trackTexture(pixels.clouds), sunPosition, atmosphere, true),
    );
    spinner.add(clouds);
  }
  const rim = atmosphereShell(radius, sunPosition, atmosphere, context);
  group.add(rim);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: context.sprites.glow,
      color: new THREE.Color(1, 0.93, 0.78),
      opacity: 0,
      ...additive,
    }),
  );
  halo.scale.setScalar(radius * LIFT_HALO_REACH);
  halo.visible = false;
  group.add(halo);

  const centre = new THREE.Vector3();
  const ring =
    pixels.ring === null
      ? null
      : ringMesh(radius, genome, context.trackTexture(pixels.ring), sunPosition, centre, context);
  if (ring !== null) group.add(ring);
  const moon = genome.moon ? makeMoon(genome, radius, sunPosition, context) : null;
  if (moon !== null) group.add(moon);

  const phase = seededRandom(genome.id)() * TAU;
  const tick = (t: number): void => {
    body.rotation.y = t * genome.spin;
    if (clouds !== null) clouds.rotation.y = t * genome.spin * 1.5 + 1;
    if (moon !== null) {
      const angle = t * 0.5 + phase;
      moon.position.set(Math.cos(angle) * radius * 2.4, Math.sin(angle) * radius * 0.4, Math.sin(angle) * radius * 2.4);
    }
    group.getWorldPosition(centre);
  };
  const ownRingTurn = ring?.quaternion.clone() ?? new THREE.Quaternion();
  const parentTurn = new THREE.Quaternion();
  const turned = new THREE.Quaternion();
  const ringUniforms = ring === null ? undefined : (ring.material as THREE.ShaderMaterial).uniforms;
  return {
    object: group,
    tick,
    hasRing: ring !== null,
    hasMoon: moon !== null,
    setLift(share) {
      halo.visible = share > 0.002;
      halo.material.opacity = LIFT_HALO_OPACITY * share;
    },
    setAtmosphere(strength) {
      (rim.material as THREE.ShaderMaterial).uniforms['strength']!.value = strength;
    },
    handOver(handover) {
      if (ring !== null && ringUniforms !== undefined) {
        const state = handover?.ring;
        ringUniforms['rIn']!.value = radius * (state?.inner ?? 1.4);
        ringUniforms['rOut']!.value = radius * (state?.outer ?? 2.4);
        ringUniforms['opacity']!.value = state?.fade ?? 1;
        ring.quaternion.copy(ownRingTurn);
        if (state !== undefined) {
          group.updateWorldMatrix(true, false);
          group.getWorldQuaternion(parentTurn);
          turned.copy(parentTurn).invert().multiply(state.turnTo);
          ring.quaternion.slerp(turned, state.weight);
        }
      }
      if (moon !== null) {
        const state = handover?.moon;
        if (state === undefined) {
          moon.scale.setScalar(1);
          return;
        }
        group.updateWorldMatrix(true, false);
        const place = group.worldToLocal(state.target.clone());
        moon.position.lerp(place, state.weight);
        moon.scale.setScalar(Math.max(1e-4, (1 + (state.shrinkTo - 1) * state.weight) * state.fade));
      }
    },
  };
}
