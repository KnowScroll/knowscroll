/**
 * Your galaxies in the scene (`galaxy/galaxy-layer.ts`): built and freed as they change, and told each frame what the
 * camera's pose means for them.
 */
import type * as THREE from 'three';
import { lerp } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { DriverFrame } from './driver-frame';
import type { DriverGalaxyMoment } from './driver-galaxy-moment';
import { inGalaxyPlace } from './driver-places';
import { createGalaxyLayer, type GalaxyLayerFrame } from './galaxy/galaxy-layer';
import { neighboursShare } from './galaxy/galaxy-look';
import type { MomentState } from './galaxy/galaxy-moment';
import { galaxyDistances, SCALE_A } from './galaxy/galaxy-stops';
import type { ViewSize } from './voyage-chains';
import type { VoyageControl, VoyageGalaxies } from './voyage-control';

/** `turned` is how far falls into black holes have turned each galaxy (`driver-galaxy-fall.ts`), read every frame. */
export function createDriverGalaxy(
  control: VoyageControl,
  moment: DriverGalaxyMoment,
  turned: ReadonlyMap<string, number>,
) {
  const galaxyLayer = createGalaxyLayer();
  /** The galaxies the layer was last made from. */
  let galaxiesDrawn: VoyageGalaxies | null = null;
  /** What this frame's pose tells the galaxy layer, for `drawScene` (which comes after it, with the camera placed). */
  const galaxyFrame: { -readonly [K in keyof GalaxyLayerFrame]: GalaxyLayerFrame[K] } = {
    t: 0,
    motion: true,
    size: { width: 1, height: 1 },
    focusDistance: 1,
    share: 1,
    inside: false,
    near: null,
    moment: null,
    turned,
  };
  /** The galaxy the layer holds the star it was for, while its moment of promotion plays (#984). */
  let formerDrawn: string | null = null;
  /** The galaxy was just built with the star it was: its programs are taken before the frame that draws it (`render`). */
  let formerWarm = false;
  return {
    attach(space: BuiltSpace) {
      formerDrawn = null;
      galaxiesDrawn = control.galaxyWorlds ?? null;
      galaxyLayer.attach(space, galaxiesDrawn);
    },
    /**
     * Tells the layer of this frame, and steps the other stars back round a galaxy. `bodies` is how much of the stars' bodies is
     * drawn, and `forming` the moment of promotion's state (null for none).
     */
    pose({ space, size, t, distance, flight, galaxies }: DriverFrame, bodies: number, forming: MomentState | null) {
      // A galaxy's own system is not drawn by the scene: the layer draws the galaxy where it stood.
      for (const world of control.galaxyWorlds?.worlds ?? []) space.grow(world.systemId, 0);
      const wantedFormer = moment.former();
      if (control.galaxyWorlds !== galaxiesDrawn) {
        galaxiesDrawn = control.galaxyWorlds ?? null;
        galaxyLayer.attach(space, galaxiesDrawn, wantedFormer);
        formerDrawn = wantedFormer;
      } else if (wantedFormer !== formerDrawn) {
        if (wantedFormer === null && formerDrawn !== null) galaxyLayer.endMoment(formerDrawn);
        else {
          galaxyLayer.attach(space, galaxiesDrawn, wantedFormer);
          formerWarm = true;
        }
        formerDrawn = wantedFormer;
      }
      const here = [control.target, flight?.from].find(
        (candidate) => candidate !== undefined && (candidate.stop === 'star' || candidate.stop === 'planet'),
      );
      galaxyFrame.t = t;
      galaxyFrame.motion = !control.reducedMotion;
      galaxyFrame.focusDistance = distance;
      galaxyFrame.share = bodies;
      galaxyFrame.inside = inGalaxyPlace(galaxies, control.target) || inGalaxyPlace(galaxies, flight?.from);
      galaxyFrame.moment = moment.drawn(forming);
      space.dimSystems(
        galaxyFrame.inside
          ? lerp(1, neighboursShare(distance, galaxyDistances(SCALE_A, size)), forming === null ? 1 : forming.look.dim)
          : 1,
      );
      galaxyFrame.near =
        here?.systemId !== undefined &&
        here.systemId !== null &&
        here.planetId !== null &&
        galaxies?.has(here.systemId) === true
          ? { systemId: here.systemId, topicId: here.planetId, facetId: here.regionId }
          : null;
    },
    /**
     * Poses the galaxies with the camera of this very frame, and returns the lenses their black holes bend the sky with, with the
     * rest.
     */
    draw(space: BuiltSpace, size: ViewSize) {
      galaxyFrame.size = size;
      return galaxyLayer.draw(space, galaxyFrame);
    },
    /** Lights a galaxy's star or planet; the layer ignores any other id. */
    light: (id: string, share: number) => galaxyLayer.light(id, share),
    /** The black hole of the galaxy `systemId`, as last drawn. */
    heart: (systemId: string | null) => galaxyLayer.heart(systemId),
    anchors: () => galaxyLayer.anchors(),
    compile: (renderer: THREE.WebGLRenderer, space: BuiltSpace) => galaxyLayer.compile(renderer, space),
    /** The star the galaxy was is new to the scene: its programs are linked now, not in the middle of the moment. */
    compileFormer(renderer: THREE.WebGLRenderer, space: BuiltSpace) {
      if (!formerWarm) return;
      formerWarm = false;
      galaxyLayer.compile(renderer, space);
    },
    dispose: () => galaxyLayer.dispose(),
  };
}
