/**
 * The person's galaxies, drawn inside the Universe's own scene (#928): the layer the camera driver (`voyage-driver.ts`) puts
 * beside the group layer and the web. Each galaxy is the gallery's (`galaxy-scene.ts`: the spiral, its glow, its stars as small
 * solar systems on their arm slots, the black hole) over the real data (`galaxy-data.ts`), standing where its system stood, so
 * nothing outside it moves. The scene's own drawing of that system is taken away (the driver draws it at no size).
 *
 * The layer builds a galaxy once and again only when something drawn of it changes. Each frame, once the camera is placed,
 * it poses every galaxy, says where its places stand on screen (the stage's named buttons stand there), and hands back the
 * one lens each black hole makes, which the driver bends the sky with. It reads the person's place only to turn the sun of a
 * star the camera is closing on, never to decide what is drawn. Loaded with the driver, on demand.
 */
import * as THREE from 'three';
import { smooth } from '../../space/paint';
import { createSceneContext, type BuiltSpace } from '../../space/scene/build-scene';
import type { PaintCache } from '../../space/scene/context';
import type { SpaceAnchor } from '../../space/space-surface';
import type { Lens } from '../sky-lens';
import type { HeartOnScreen, VoyageGalaxies } from '../voyage-control';
import { focalOf, type ViewSize } from '../voyage-chains';
import { HAZE_REACH } from './galaxy-haze';
import { galaxyKey, turnOf, type GalaxyWorldData } from './galaxy-data';
import type { MomentState } from './galaxy-moment';
import { createGalaxyScene, type GalaxyScene, type GalaxySceneView } from './galaxy-scene';
import { galaxyDistances, SCALE_A } from './galaxy-stops';

/** What a frame needs to pose the galaxies. */
export interface GalaxyLayerFrame {
  /** Scene time, seconds. */
  readonly t: number;
  /** False under reduced motion: nothing of a galaxy moves by itself. */
  readonly motion: boolean;
  readonly size: ViewSize;
  /** How far the camera is from what it looks at: a star's sun fades as the camera closes on one of its planets by it. */
  readonly focusDistance: number;
  /** How much of the stars' bodies is drawn, 0 to 1 (the web takes them away as the camera climbs): 1 off the web. */
  readonly share: number;
  /**
   * The camera is at, or flying to or from, a place of a galaxy (the galaxy, its heart, a star, a planet): it comes closer
   * to a thing there than the scene's near plane allows, and the plane is drawn in to match while it is.
   */
  readonly inside: boolean;
  /** The star and planet (by id) the camera is at or flying to, for the sun that fades; null for none. */
  readonly near: { readonly systemId: string; readonly topicId: string; readonly facetId: string | null } | null;
  /** The moment of promotion playing in the galaxy `systemId` this frame, and its state (`galaxy-moment.ts`); null for none. */
  readonly moment: { readonly systemId: string; readonly state: MomentState } | null;
  /** How far a fall into a black hole has turned a galaxy, radians, by system id (`fall-run.ts`'s `fallTurn`): added to its own turn, and kept after the fall. */
  readonly turned: ReadonlyMap<string, number>;
}

export interface GalaxyLayer {
  /**
   * The driver is attached to `space`: draws `galaxies` in it, building what is new and keeping what is not. `momentOf` is the
   * galaxy whose moment of promotion is about to play: it is built with the star it was (`GalaxySubject.before`), and only
   * while it plays; null for none.
   */
  attach(space: BuiltSpace, galaxies: VoyageGalaxies | null, momentOf?: string | null): void;
  /** The moment of promotion of `systemId` is over: the star it was is freed, and the galaxy is as it is at rest. */
  endMoment(systemId: string): void;
  /** Takes the layer's programs before the first frame that needs them, so no flight stalls linking one. */
  compile(renderer: THREE.WebGLRenderer, space: BuiltSpace): void;
  /** Poses every galaxy for a frame whose camera is `space.camera`; returns the lenses the black holes make. */
  draw(space: BuiltSpace, frame: GalaxyLayerFrame): readonly Lens[];
  /** Lights a galaxy's star or planet softly while a finger is on its button (`touch-light.ts`); other ids are ignored. */
  light(id: string, share: number): void;
  /** The named places of the galaxies as the last frame drew them, for the stage's buttons. */
  anchors(): SpaceAnchor[];
  /** The black hole of the galaxy `systemId`, as last drawn; null for another system or one not drawn. */
  heart(systemId: string | null): HeartOnScreen | null;
  /** Draws nothing (no galaxies are in the scene's definition). */
  hide(): void;
  dispose(): void;
}

interface Built {
  /** The textures this galaxy's own scene context made (its stars' planets, suns and glows), freed with it. */
  readonly textures: readonly THREE.Texture[];
  /** What it was built from; the moment's star is part of it while it stands. */
  key: string;
  readonly world: GalaxyWorldData;
  readonly scene: GalaxyScene;
  view: GalaxySceneView | null;
}

/** The scene's own near plane (`buildSpace`), which the layer gives back once the camera is out of a galaxy. */
const SCENE_NEAR = 0.1;
/** Inside a galaxy the near plane is this share of the distance to what the camera looks at, at most the scene's. */
const NEAR_SHARE = 0.05;

/** A galaxy smaller than this, in points across, is not drawn at all (the glow fades in from half a point). */
const LEAST_PX = 0.5;

/** A star's sun and a planet of it are drawn as anchors only while their light is this much of its whole. */
const STARS_SHOWN = 0.02;

export function createGalaxyLayer(): GalaxyLayer {
  let built = new Map<string, Built>();
  let drawnIn: THREE.Scene | null = null;
  /** What a planet's paint is made of, shared by every galaxy (pixels, not GPU memory): one painted once is painted once. */
  const paint: PaintCache = new Map();
  let anchorsNow: SpaceAnchor[] = [];
  const seen = new THREE.Frustum();
  const projected = new THREE.Matrix4();

  /** Takes a galaxy out of its scene and frees everything it built, its textures included. */
  const release = (entry: Built): void => {
    entry.scene.root.removeFromParent();
    entry.scene.dispose();
    for (const texture of entry.textures) texture.dispose();
  };
  const freeAll = (): void => {
    for (const entry of built.values()) release(entry);
    built = new Map();
  };

  return {
    attach(space, galaxies, momentOf = null) {
      const wanted = new Map((galaxies?.worlds ?? []).map((world) => [world.systemId, world] as const));
      // What is kept keeps its objects (they move into the new scene); what changed is built again; what went is freed.
      const next = new Map<string, Built>();
      for (const [id, world] of wanted) {
        const key = id === momentOf ? `${galaxyKey(world)}|moment` : galaxyKey(world);
        const kept = built.get(id);
        if (kept !== undefined && kept.key === key) {
          next.set(id, kept);
          continue;
        }
        // A context of its own, so its textures go when it does.
        const own = createSceneContext([1e9, 2e9], space.pixelRatio.value, paint);
        const subject = id === momentOf ? { ...world.subject, before: world.former } : world.subject;
        const scene = createGalaxyScene(subject, own.context, space.pixelRatio.value);
        scene.setVisible(false);
        next.set(id, { key, world, scene, view: null, textures: own.textures });
      }
      for (const [id, entry] of built) {
        if (next.get(id) === entry) continue;
        release(entry);
      }
      built = next;
      for (const entry of built.values()) space.scene.add(entry.scene.root);
      drawnIn = space.scene;
      anchorsNow = [];
    },
    compile(renderer, space) {
      for (const entry of built.values()) {
        const was = entry.scene.root.visible;
        // `compile` skips what is not visible; what it collects is taken at once, so it may be hidden again.
        entry.scene.setVisible(true);
        renderer.compileAsync(entry.scene.root, space.camera, space.scene).catch(() => undefined);
        entry.scene.setVisible(was);
      }
    },
    draw(space, frame) {
      if (drawnIn !== space.scene) {
        for (const entry of built.values()) space.scene.add(entry.scene.root);
        drawnIn = space.scene;
      }
      const camera = space.camera;
      if (built.size === 0) return [];
      const near = frame.inside ? Math.min(SCENE_NEAR, frame.focusDistance * NEAR_SHARE) : SCENE_NEAR;
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
      const lenses: Lens[] = [];
      const anchors: SpaceAnchor[] = [];
      const distances = galaxyDistances(SCALE_A, frame.size);
      const focal = focalOf(frame.size);
      camera.updateMatrixWorld();
      seen.setFromProjectionMatrix(projected.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const entry of built.values()) {
        const { world, scene } = entry;
        const systemId = world.systemId;
        const centre = new THREE.Vector3(world.subject.centre.x, 0, world.subject.centre.z);
        const near = frame.near?.systemId === systemId ? frame.near : null;
        const star = near === null ? -1 : world.stars.findIndex((each) => each.topicId === near.topicId);
        const index =
          star < 0 || near?.facetId === undefined || near.facetId === null
            ? -1
            : (world.stars[star]?.facetIds.indexOf(near.facetId) ?? -1);
        // A galaxy the camera cannot see (off the screen, behind it, or under half a point across) is neither posed nor drawn.
        const reach = new THREE.Sphere(centre, HAZE_REACH * world.subject.scale.radius);
        if (
          !seen.intersectsSphere(reach) ||
          (focal * world.subject.scale.radius) / Math.max(camera.position.distanceTo(centre), 1e-9) < LEAST_PX
        ) {
          scene.setVisible(false);
          entry.view = null;
          continue;
        }
        scene.setVisible(true);
        const view = scene.update(
          {
            t: frame.t,
            motion: frame.motion,
            turn: turnOf(world, frame.t, frame.motion) + (frame.turned.get(systemId) ?? 0),
            distances,
            distance: camera.position.distanceTo(centre),
            share: frame.share,
            ...(frame.moment?.systemId === systemId ? { moment: frame.moment.state } : {}),
            ...(star < 0 || index < 0
              ? {}
              : {
                  dayside: {
                    star,
                    index,
                    share: smooth(Math.log(distances.star), Math.log(distances.planet), Math.log(frame.focusDistance)),
                  },
                }),
          },
          camera,
          frame.size,
        );
        entry.view = view;
        if (view.lens !== null) lenses.push(view.lens);
        // While its moment plays the stars are still being born: none is a place to name or tap yet.
        const forming = frame.moment?.systemId === systemId && !frame.moment.state.done;
        if (forming || view.look.stars <= STARS_SHOWN) continue;
        for (const each of view.stars) {
          anchors.push({
            id: each.id,
            kind: 'system',
            name: each.name,
            systemId,
            x: each.sun.x,
            y: each.sun.y,
            radiusPx: each.sun.radiusPx,
            visible: each.sun.visible,
          });
          for (const planet of each.planets)
            anchors.push({
              id: planet.id,
              kind: 'planet',
              name: planet.name,
              // A facet belongs to its topic's star: the stage names the planets of the star the camera is at.
              systemId: each.id,
              x: planet.x,
              y: planet.y,
              radiusPx: planet.radiusPx,
              visible: planet.visible,
            });
        }
      }
      anchorsNow = anchors;
      return lenses;
    },
    light(id, share) {
      for (const entry of built.values()) entry.scene.light(id, share);
    },
    endMoment(systemId) {
      const entry = built.get(systemId);
      if (entry === undefined) return;
      entry.scene.endMoment();
      // It is the galaxy at rest now, so it is not built again for this.
      entry.key = galaxyKey(entry.world);
    },
    anchors: () => anchorsNow,
    heart(systemId) {
      const entry = systemId === null ? undefined : built.get(systemId);
      const view = entry?.view;
      if (entry === undefined || view === null || view === undefined) return null;
      return {
        systemId: entry.world.systemId,
        name: `The heart of ${entry.world.subject.name}`,
        x: view.heart.x,
        y: view.heart.y,
        radiusPx: view.heart.radiusPx,
        visible: view.heart.visible && view.look.hole > 0.01,
        nameShare: view.look.heartName,
        disc: view.disc,
      };
    },
    hide() {
      for (const entry of built.values()) {
        entry.scene.setVisible(false);
        entry.view = null;
      }
      anchorsNow = [];
    },
    dispose() {
      freeAll();
      drawnIn = null;
    },
  };
}
