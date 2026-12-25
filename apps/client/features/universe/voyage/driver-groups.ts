/** The superclusters and clusters (#871): the layer that draws them (`groups/group-layer.ts`) and where their centres are on screen. */
import * as THREE from 'three';
import { smooth } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { Flight } from './driver-flight';
import type { DriverFrame } from './driver-frame';
import { sceneryShare, starsLitShare } from './groups/cluster-phone';
import { createGroupLayer, openness, stopScaleOf, type GroupState } from './groups/group-layer';
import { SUPERCLUSTER_RADIUS } from './groups/group-layout';
import { clusterAtTarget, specsOf, superclusterAt } from './groups/group-view';
import type { Stop, VoyageTarget } from './ladder';
import { projectDisc } from './screen-projection';
import { clusterStopDistance, focalOf, superclusterStopDistance, type ViewSize } from './voyage-chains';
import type { GroupOnScreen, GroupsOnScreen, VoyageControl, VoyageGroups } from './voyage-control';
import { vec } from './voyage-view';

/** The stops where the groups' centres are named and tapped: the web (superclusters) and the group stops themselves. */
const showsGroups = (stop: Stop | null): boolean => stop === 'web' || stop === 'supercluster' || stop === 'cluster';

/**
 * The drawn supercluster fades out between these shares of a cluster stop's distance, so it is gone by the time the camera
 * is down at a star (a star stands at a fifth of a cluster's distance or less) and whole from a cluster stop out.
 */
const GROUP_GONE_AT = 0.25;
const GROUP_WHOLE_AT = 0.9;

export function createDriverGroups(control: VoyageControl) {
  const groupLayer = createGroupLayer();
  /** The groups the layer was last made from. */
  let groupsDrawn: VoyageGroups | null = null;

  /**
   * Makes the supercluster layer from the groups the screen has now, in `space` (attach, and again whenever the groups change:
   * a cluster that formed is a new field, one that did not is kept).
   */
  const syncGroups = (space: BuiltSpace) => {
    groupsDrawn = control.placeGroups ?? null;
    groupLayer.attach(space, groupsDrawn === null ? [] : specsOf(groupsDrawn.index, groupsDrawn.placement));
  };
  const centreInView = new THREE.Vector3();
  /** A group's centre on the ground on screen, with its nominal radius there; null when it is behind the camera. */
  const discOnScreen = (
    space: BuiltSpace,
    id: string,
    spot: { readonly x: number; readonly z: number; readonly radius: number },
    size: ViewSize,
  ): GroupOnScreen | null => {
    const disc = projectDisc(centreInView.set(spot.x, 0, spot.z), spot.radius, space.camera, size);
    return disc === null ? null : { id, ...disc };
  };

  return {
    attach: syncGroups,
    /**
     * Draws the superclusters for this frame's camera; `webRest` is the web stop's distance, null without one. Returns how much
     * the stars of a cluster are lit as they stand, on a phone at its stop (`starsLitShare`); 0 anywhere else.
     */
    draw({ space, size, distance, cameraPosition, flight }: DriverFrame, webRest: number | null): number {
      if (control.placeGroups !== groupsDrawn) syncGroups(space);
      const groups = control.placeGroups ?? null;
      if (groups === null) {
        groupLayer.hide();
        return 0;
      }
      // The supercluster you are in is whole, the others dim; all of it thins out as the camera comes down to a star.
      const inside = superclusterAt(groups.index, control.target, groups.inView);
      const clusterAt = clusterStopDistance(size);
      // The cluster the camera is at, coming to or leaving opens by how near the camera is: its scenery comes in and the
      // clump over its stars fades. A flight out of a cluster has its target set at once, so the cluster it leaves is
      // asked too, and the more open of the two is drawn: it closes as the camera climbs, as it opened coming in.
      const cameraAt = vec(cameraPosition);
      const openOf = (place: VoyageTarget | undefined) => {
        const cluster = place === undefined ? undefined : clusterAtTarget(groups.index, groups.placement, place);
        if (cluster === undefined) return undefined;
        const away = Math.hypot(
          cameraAt[0] - cluster.centre[0],
          cameraAt[1] - cluster.centre[1],
          cameraAt[2] - cluster.centre[2],
        );
        return { superclusterId: cluster.superclusterId, slot: cluster.slot, openness: openness(away, clusterAt) };
      };
      const open = [openOf(control.target), openOf(flight?.from)]
        .filter((candidate) => candidate !== undefined)
        .sort((a, b) => b.openness - a.openness)[0];
      groupLayer.show({
        space,
        cameraAt,
        stateOf: (id): GroupState => (id === inside ? 'full' : 'dim'),
        keep: smooth(GROUP_GONE_AT * clusterAt, GROUP_WHOLE_AT * clusterAt, distance),
        // A phone stands farther from a supercluster, in its radii, than a desktop does: the layer measures in that.
        stopRadii: superclusterStopDistance(size) / SUPERCLUSTER_RADIUS,
        // A wide screen draws a supercluster larger at its stop than the mock's phone: the layer draws it denser.
        stopScale: stopScaleOf((SUPERCLUSTER_RADIUS * focalOf(size)) / superclusterStopDistance(size)),
        // The superclusters are seen at the web stop, each its shape, and thin out only past it.
        ...(webRest === null ? {} : { webRadii: webRest / SUPERCLUSTER_RADIUS }),
        ...(open === undefined ? {} : { open }),
        scenery: sceneryShare(size.width),
      });
      return (open?.openness ?? 0) * starsLitShare(size.width);
    },
    /**
     * The groups' centres on screen while a group stop is in play (the camera is at the web, a supercluster or a cluster, or a
     * flight leaves one of them): every supercluster while the web or a supercluster is, and the clusters of the supercluster
     * in view while a supercluster or a cluster is. The screen draws named buttons there; nothing is raycast.
     */
    onScreen(space: BuiltSpace, size: ViewSize, flight: Flight | null): GroupsOnScreen | null {
      const groups = control.placeGroups;
      const stops = [control.target.stop, flight?.from.stop ?? null];
      if (groups === null || groups === undefined || !stops.some(showsGroups)) return null;
      const { placement, index } = groups;
      const wide = stops.some((stop) => stop === 'web' || stop === 'supercluster');
      const near = stops.some((stop) => stop === 'supercluster' || stop === 'cluster');
      const inside = superclusterAt(index, control.target, groups.inView);
      const found = (ids: Iterable<string>, spots: ReadonlyMap<string, { x: number; z: number; radius: number }>) => {
        const result: GroupOnScreen[] = [];
        for (const id of ids) {
          const spot = spots.get(id);
          const at = spot === undefined ? null : discOnScreen(space, id, spot, size);
          if (at !== null) result.push(at);
        }
        return result;
      };
      return {
        superclusters: wide
          ? found(
              index.read.superclusters.map((group) => group.id),
              placement.superclusters,
            )
          : [],
        clusters: near ? found(index.clustersIn.get(inside) ?? [], placement.clusters) : [],
      };
    },
    compile: (renderer: THREE.WebGLRenderer, space: BuiltSpace) => groupLayer.compile(renderer, space),
    dispose: () => groupLayer.dispose(),
  };
}
