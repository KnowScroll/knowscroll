/**
 * A galaxy and its cluster, drawn (#928: the developer gallery; loaded on demand by `load-galaxy-renderer.ts`, so three.js
 * stays out of every other bundle). The scene is made once: the cluster's ordinary stars where the layout puts them, the
 * galaxy at its star's old place, inside that star's reach (`galaxy-scene.ts`, which the Universe's own camera driver draws
 * with as well), and:
 *
 * - the deep field: the trial's star boxes (`sky-boxes.ts`, driven by `star-boxes.ts` as the voyage drives them), so the
 *   sky behind slides by depth as the camera moves and streaks in a fast flight;
 * - one lens round the black hole through the trial's sky pass (`sky-pass.ts`), so only the background bends.
 *
 * What shows at each distance is `galaxy-look.ts`'s. Each frame is a pure function of what it is handed.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../space/camera-rig';
import { FIELD_OF_VIEW } from '../../space/camera-rig';
import { createSceneContext } from '../../space/scene/build-scene';
import { addStarBoxes } from '../../space/scene/sky-boxes';
import { BACKGROUND_LAYER } from '../../space/scene/sky';
import type { SpaceSystemDefinition } from '../../space/space-definition';
import type { SpaceSurface } from '../../space/space-surface';
import { CLUSTER_RADIUS } from '../groups/group-layout';
import { createSkyPass } from '../sky-pass';
import { createStarBoxes } from '../star-boxes';
import { focalOf, type ViewSize } from '../voyage-chains';
import { planetDirection } from '../voyage-view';
import { buildFading, createGalaxyScene, type GalaxyDisc, type GalaxySubject } from './galaxy-scene';
import type { MomentState } from './galaxy-moment';

import { type GalaxyLook } from './galaxy-look';
import { type GalaxyDistances } from './galaxy-stops';

export type { GalaxyDisc };

/** What is drawn: the galaxy, its stars and the cluster round it. */
export interface GalaxyWorld extends GalaxySubject {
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
  /** The moment of promotion is playing: what it holds back, and how its star becomes the galaxy. Absent at rest. */
  readonly moment?: MomentState;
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

  const neighbours = world.neighbours.map((definition) => buildFading(context, definition, scene));
  const galaxy = createGalaxyScene(world, context, surface.pixelRatio);
  scene.add(galaxy.root);

  const at = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const dayward = new THREE.Vector3();

  return {
    draw(frame) {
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
      scene.updateMatrixWorld();
      const view = galaxy.update(
        {
          t: frame.t,
          motion: frame.motion,
          turn: frame.turn,
          distances: frame.distances,
          distance: frame.distance,
          ...(frame.moment === undefined ? {} : { moment: frame.moment }),
          ...(frame.dayside === undefined
            ? {}
            : { dayside: { star: frame.dayside.star, index: frame.dayside.index, share: frame.dayside.share } }),
        },
        camera,
        size,
      );
      const { look } = view;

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

      renderer.info.autoReset = false;
      renderer.info.reset();
      skyPass.draw(renderer, { scene, camera }, view.lens === null ? [] : [view.lens], size);
      renderer.info.autoReset = true;
      surface.present?.();

      const anchors: GalaxyAnchor[] = [
        { id: 'galaxy', name: world.name, kind: 'galaxy', ...view.galaxy },
        { id: 'heart', name: `The heart of ${world.name}`, kind: 'heart', ...view.heart },
      ];
      for (const star of view.stars) {
        anchors.push({ id: star.id, name: star.name, kind: 'star', ...star.sun });
        for (const planet of star.planets)
          anchors.push({
            id: planet.id,
            name: planet.name,
            kind: 'planet',
            starId: star.id,
            x: planet.x,
            y: planet.y,
            radiusPx: planet.radiusPx,
            visible: planet.visible,
          });
      }
      for (const neighbour of neighbours) {
        const sun = neighbour.built.anchors.find((anchor) => anchor.kind === 'system');
        if (sun === undefined) continue;
        sun.object.getWorldPosition(at);
        const projected = at.clone().project(camera);
        const depth = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
        anchors.push({
          id: neighbour.definition.id,
          name: neighbour.definition.name,
          kind: 'neighbour',
          x: ((projected.x + 1) / 2) * size.width,
          y: ((1 - projected.y) / 2) * size.height,
          radiusPx: (focalOf(size) * sun.radius * sun.object.getWorldScale(at).x) / Math.max(depth, 1e-9),
          visible: depth > 0,
        });
      }
      return {
        anchors,
        disc: view.disc,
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
      galaxy.dispose();
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((each) => each.dispose());
        else material?.dispose();
      });
      for (const texture of textures) texture.dispose();
      renderer.dispose();
      if (options?.releaseContext === true && surface.context === undefined) renderer.forceContextLoss();
    },
  };
}
