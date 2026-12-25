/** The disc of dust motes round the place in view (`play/motes-layer.ts`): where it is and how much of it shows. */
import * as THREE from 'three';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { DriverFrame } from './driver-frame';
import { UNIVERSE_TARGET } from './driver-places';
import { createMotesLayer, motesShare, type MotesFrame } from './play/motes-layer';
import { chainOf, type ChainPlaces, type ViewSize } from './voyage-chains';
import type { VoyageControl, VoyageGroups } from './voyage-control';

/**
 * The dust motes fill a disc this many times the reach of the stars they float among (the prototype's `RC + 260`, at
 * least 520, over a first stars' patch of about 300).
 */
const MOTES_REACH = 1.6;

export function createDriverMotes(control: VoyageControl) {
  const motesLayer = createMotesLayer();
  /**
   * What the motes are drawn with, changed in place each frame. The disc is the last place that had one, kept while the
   * place in view has none of its own (a supercluster), so they fade rather than jump; `motesDisc` says whether there is.
   */
  const motesFrame: { -readonly [K in keyof MotesFrame]: MotesFrame[K] } & { centre: [number, number, number] } = {
    centre: [0, 0, 0],
    radius: 0,
    share: 0,
    stopDistance: 1,
    stir: null,
    reducedMotion: false,
    dt: 0,
  };
  let motesDisc = false;
  /** What the disc was last worked out for: it is worked out again only when one of these changes. */
  let motesFor: {
    readonly target: string;
    readonly groups: VoyageGroups | null | undefined;
    readonly focus: VoyageControl['universeFocus'];
    readonly reach: number | undefined;
    readonly width: number;
    readonly height: number;
  } | null = null;
  const motesCentre = new THREE.Vector3();

  /**
   * The disc the dust motes fill: round the cluster in view (at a cluster, or a star of it) for an account with groups,
   * else round your whole universe, with the distance of that place's stop. Undefined where neither applies.
   */
  const motesDiscOf = (places: ChainPlaces, size: ViewSize) => {
    const { stop, groupId, systemId } = control.target;
    const groups = places.groups;
    if (groups === undefined) {
      const focus = control.universeFocus;
      const reach = control.wholeReach ?? Math.max(focus.halfWidth, focus.halfDepth);
      return {
        centre: [focus.center.x, 0, focus.center.z] as const,
        radius: reach * MOTES_REACH,
        stopDistance: chainOf(UNIVERSE_TARGET, places, size).stopDistance,
      };
    }
    const clusterId =
      stop === 'cluster' ? (groupId ?? null) : systemId === null ? null : (groups.of(systemId)?.cluster ?? null);
    const spot = clusterId === null ? undefined : groups.spot(clusterId);
    if (clusterId === null || spot === undefined) return undefined;
    return {
      centre: [spot.x, 0, spot.z] as const,
      radius: spot.radius * MOTES_REACH,
      stopDistance: chainOf(
        { stop: 'cluster', groupId: clusterId, systemId: null, planetId: null, regionId: null },
        places,
        size,
      ).stopDistance,
    };
  };

  /** Sets the motes' disc for this frame, working it out again only when what it depends on changed; false: none yet. */
  const placeMotes = (places: ChainPlaces, size: ViewSize, currentKey: string): boolean => {
    const same =
      motesFor !== null &&
      motesFor.target === currentKey &&
      motesFor.groups === control.placeGroups &&
      motesFor.focus === control.universeFocus &&
      motesFor.reach === control.wholeReach &&
      motesFor.width === size.width &&
      motesFor.height === size.height;
    if (same) return motesDisc;
    motesFor = {
      target: currentKey,
      groups: control.placeGroups,
      focus: control.universeFocus,
      reach: control.wholeReach,
      width: size.width,
      height: size.height,
    };
    const disc = motesDiscOf(places, size);
    if (disc === undefined) return motesDisc;
    motesFrame.centre[0] = disc.centre[0];
    motesFrame.centre[1] = disc.centre[1];
    motesFrame.centre[2] = disc.centre[2];
    motesFrame.radius = disc.radius;
    motesFrame.stopDistance = disc.stopDistance;
    motesDisc = true;
    return true;
  };

  return {
    attach(space: BuiltSpace) {
      // Built now, where play is offered, so its shader is linked with the scene's and never mid-flight.
      if (control.motes !== null && control.motes !== undefined) motesLayer.attach(space);
    },
    /** The dust motes among your stars, which a held finger stirs (`play/`), round the place in view (`currentKey`, its target's). */
    show({ space, size, places, dt, cameraPosition }: DriverFrame, currentKey: string) {
      const motes = control.motes ?? null;
      if (motes !== null && placeMotes(places, size, currentKey)) {
        const [mx, my, mz] = motesFrame.centre;
        motesFrame.share = motesShare(cameraPosition.distanceTo(motesCentre.set(mx, my, mz)), motesFrame.stopDistance);
        motesFrame.stir = motes.stir;
        motesFrame.reducedMotion = control.reducedMotion;
        motesFrame.dt = dt;
        motesLayer.show(space, size, motesFrame);
      } else motesLayer.show(space, size, null);
    },
    compile: (renderer: THREE.WebGLRenderer, space: BuiltSpace) => motesLayer.compile(renderer, space),
    dispose: () => motesLayer.dispose(),
  };
}
