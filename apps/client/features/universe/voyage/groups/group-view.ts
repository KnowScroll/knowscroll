/**
 * What the screen needs to know of a groups read (#871) beyond where things sit: which group is in view, where Back and the
 * rail go from it, a group's name, and the chains and layer specs the camera and the drawing take from it. Pure: no React, no
 * three.js, no clock. The read itself is `PlaceGroups` (client-core's `readPlaceGroups`); where its groups sit on the
 * ground is `group-layout.ts`.
 */
import type { PlaceGroups } from '@knowscroll/client-core';
import type { GroupStop } from '../ladder';
import type { GroupChains } from '../voyage-chains';
import { clusterPlacesOf } from './group-field';
import type { GroupSpec } from './group-layer';
import type { GroupPlacement } from './group-layout';

/**
 * The part of a groups read the device uses: the names and the three lists, and the subjects that became galaxies (#975),
 * each in the order it formed.
 */
export type GroupsRead = Pick<PlaceGroups, 'superclusters' | 'clusters' | 'stars' | 'galaxies'>;

/** A groups read looked up by id, made once per read. */
export interface GroupIndex {
  readonly read: GroupsRead;
  /** The cluster a star is in and that cluster's supercluster, by the star's system id. */
  readonly starIn: ReadonlyMap<string, { readonly cluster: string; readonly supercluster: string }>;
  /** The supercluster of each cluster. */
  readonly parentOf: ReadonlyMap<string, string>;
  /** Each group's name, and which level each id is. */
  readonly names: ReadonlyMap<string, string>;
  readonly levels: ReadonlyMap<string, GroupStop['level']>;
  /** The clusters of each supercluster, in the order they formed. */
  readonly clustersIn: ReadonlyMap<string, readonly string[]>;
  /** The system id of the star that joined last: where a person with no last place is taken. */
  readonly newest: string | undefined;
  /**
   * The systems that are galaxies (#928): a star whose subject outgrew it. Only those the read also holds as stars, so a
   * galaxy the map has not drawn yet is not one here. Written once and never undone, so a galaxy only ever joins.
   */
  readonly galaxies: ReadonlySet<string>;
}

/** Looks a read up. A read the screen has not been given, or one with no star in it, is "no groups yet": null. */
export function indexGroups(read: GroupsRead | null): GroupIndex | null {
  if (read === null || read.stars.length === 0) return null;
  const names = new Map<string, string>();
  const levels = new Map<string, GroupStop['level']>();
  for (const group of read.superclusters) {
    names.set(group.id, group.name);
    levels.set(group.id, 'supercluster');
  }
  const parentOf = new Map<string, string>();
  const clustersIn = new Map<string, string[]>();
  for (const group of read.clusters) {
    names.set(group.id, group.name);
    levels.set(group.id, 'cluster');
    parentOf.set(group.id, group.superclusterId);
    clustersIn.set(group.superclusterId, [...(clustersIn.get(group.superclusterId) ?? []), group.id]);
  }
  const starIn = new Map<string, { cluster: string; supercluster: string }>();
  for (const star of read.stars) {
    const supercluster = parentOf.get(star.clusterId);
    if (supercluster !== undefined) starIn.set(star.systemId, { cluster: star.clusterId, supercluster });
  }
  const galaxies = new Set(read.galaxies.map((galaxy) => galaxy.systemId).filter((id) => starIn.has(id)));
  return {
    read,
    starIn,
    parentOf,
    names,
    levels,
    clustersIn,
    newest: read.stars[read.stars.length - 1]!.systemId,
    galaxies,
  };
}

/** Whether two reads say the same: a re-read that changed nothing keeps the object, so nothing is laid out again. */
export function sameGroups(a: GroupsRead | null, b: GroupsRead | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const same = <T>(left: readonly T[], right: readonly T[], equal: (x: T, y: T) => boolean) =>
    left.length === right.length && left.every((item, at) => equal(item, right[at]!));
  return (
    same(a.superclusters, b.superclusters, (x, y) => x.id === y.id && x.name === y.name) &&
    same(
      a.clusters,
      b.clusters,
      (x, y) => x.id === y.id && x.name === y.name && x.superclusterId === y.superclusterId,
    ) &&
    same(a.stars, b.stars, (x, y) => x.systemId === y.systemId && x.clusterId === y.clusterId) &&
    same(a.galaxies, b.galaxies, (x, y) => x.systemId === y.systemId)
  );
}

/**
 * The galaxies of your own Universe (#928): none for a friend's, whatever the groups in hand hold (a visit's read has none, and
 * the galaxy path is reached only for your own scope), and none for a universe with none. The one place the screen asks.
 */
export function ownGalaxies(groups: GroupIndex | null, visitor: boolean): ReadonlySet<string> | null {
  return visitor || groups === null || groups.galaxies.size === 0 ? null : groups.galaxies;
}

/** A group's name; nothing for an id the read does not hold. */
export const nameOfGroup = (groups: GroupIndex, id: string): string | undefined => groups.names.get(id);

/**
 * Where a person with groups is when nothing says otherwise: the supercluster of the star they were last at, else of the
 * newest star. Null only for a read with no star (which {@link indexGroups} already calls "no groups").
 */
export function homeGroup(groups: GroupIndex, lastSystemId: string | null | undefined): GroupStop {
  const own = lastSystemId === null || lastSystemId === undefined ? undefined : groups.starIn.get(lastSystemId);
  const supercluster = own?.supercluster ?? groups.starIn.get(groups.newest ?? '')?.supercluster;
  // A newest star whose cluster the read does not hold cannot happen in a valid read; fall back to the first supercluster.
  return { level: 'supercluster', id: supercluster ?? groups.read.superclusters[0]!.id };
}

/**
 * The group in view: the one the person was last at (held by the outer stop's store) while the read still holds it, else
 * their home supercluster. A group an earlier read or another account held is not in view.
 */
export function groupInView(
  groups: GroupIndex,
  stored: GroupStop | null,
  lastSystemId: string | null | undefined,
): GroupStop {
  return stored !== null && groups.levels.get(stored.id) === stored.level ? stored : homeGroup(groups, lastSystemId);
}

/** The supercluster a group is in (itself, for a supercluster). */
export function superclusterOfGroup(groups: GroupIndex, group: GroupStop): GroupStop {
  if (group.level === 'supercluster') return group;
  return { level: 'supercluster', id: groups.parentOf.get(group.id) ?? group.id };
}

/** The cluster of a star, as a stop; nothing for a star no group holds yet. */
export function clusterOfStar(groups: GroupIndex, systemId: string): GroupStop | undefined {
  const own = groups.starIn.get(systemId);
  return own === undefined ? undefined : { level: 'cluster', id: own.cluster };
}

/**
 * One stop out from a group: a cluster goes to its supercluster; a supercluster has no group above it, so it goes to the
 * web (null here; the caller knows whether this screen has a web stop, and else goes past the rim).
 */
export function outwardOfGroup(groups: GroupIndex, group: GroupStop): GroupStop | null {
  return group.level === 'cluster' ? superclusterOfGroup(groups, group) : null;
}

/**
 * The group the rail's "Supercluster" or "Cluster" goes to, from where the person is: the star in view (its cluster or
 * its supercluster), else the group in view. A "Cluster" asked for while the group in view is a supercluster is nowhere
 * (the rail lists it only from inside one).
 */
export function groupForRail(
  groups: GroupIndex,
  level: GroupStop['level'],
  where: { readonly systemId: string | null; readonly group: GroupStop },
): GroupStop | null {
  const own = where.systemId === null ? undefined : groups.starIn.get(where.systemId);
  if (own !== undefined) return { level, id: level === 'cluster' ? own.cluster : own.supercluster };
  if (level === 'supercluster') return superclusterOfGroup(groups, where.group);
  return where.group.level === 'cluster' ? where.group : null;
}

/** The star a person was last at, as a system id: a system, or the system a planet or a region is in. */
export function systemOfPlace(
  byId: ReadonlyMap<string, { readonly kind: string; readonly parentId: string }>,
  placeId: string | undefined,
): string | null {
  let id = placeId;
  // A region's planet, then its system: at most three steps, and a loop that cannot run forever on a broken parent chain.
  for (let step = 0; step < 4 && id !== undefined; step += 1) {
    const place = byId.get(id);
    if (place === undefined) return null;
    if (place.kind === 'system') return id;
    id = place.parentId;
  }
  return null;
}

/** What a camera chain needs of the groups: which a star is in, and where each sits (`voyage-chains.ts`). */
export function chainsOf(groups: GroupIndex, placement: GroupPlacement): GroupChains {
  return {
    of: (systemId) => groups.starIn.get(systemId),
    superclusterOf: (clusterId) => groups.parentOf.get(clusterId),
    spot: (groupId) => placement.superclusters.get(groupId) ?? placement.clusters.get(groupId),
  };
}

/** The superclusters the layer draws, with where each one's clusters are (the layout's, in the order they formed). */
export function specsOf(groups: GroupIndex, placement: GroupPlacement): GroupSpec[] {
  return groups.read.superclusters.flatMap((group): GroupSpec[] => {
    const spot = placement.superclusters.get(group.id);
    if (spot === undefined) return [];
    const clusters = (groups.clustersIn.get(group.id) ?? []).flatMap((id) => {
      const cluster = placement.clusters.get(id);
      return cluster === undefined ? [] : [cluster];
    });
    return [
      { id: group.id, centre: [spot.x, 0, spot.z], radius: spot.radius, clusters: clusterPlacesOf(spot, clusters) },
    ];
  });
}

/**
 * The supercluster in view for a target: that of the star it is at or in, else the group it is at (a cluster's parent). Used
 * to show the supercluster you are in whole and the others dim.
 */
export function superclusterInView(
  groups: GroupIndex,
  target: { readonly groupId?: string | null | undefined; readonly stop: string; readonly systemId: string | null },
): string | undefined {
  if (target.systemId !== null) return groups.starIn.get(target.systemId)?.supercluster;
  if (target.groupId === undefined || target.groupId === null) return undefined;
  return groups.levels.get(target.groupId) === 'cluster' ? groups.parentOf.get(target.groupId) : target.groupId;
}

/**
 * The supercluster the camera is in, for drawing and naming: that of the star or group it is at (`superclusterInView`), else,
 * at the web and beyond, the one in view (`inView`, the group the person was last at or their home).
 */
export function superclusterAt(
  groups: GroupIndex,
  target: { readonly groupId?: string | null | undefined; readonly stop: string; readonly systemId: string | null },
  inView: GroupStop,
): string {
  return superclusterInView(groups, target) ?? superclusterOfGroup(groups, inView).id;
}

/**
 * The cluster the camera is at or in, for opening it in the drawing: the cluster of the star it is at, or the cluster
 * stop it is at. Its slot is its place among its supercluster's clusters (the layout's ordinal), and its centre is where
 * the layout put it. Nothing at a supercluster, the web or beyond, or for a star no group holds yet.
 */
export function clusterAtTarget(
  groups: GroupIndex,
  placement: GroupPlacement,
  target: { readonly groupId?: string | null | undefined; readonly systemId: string | null },
):
  | { readonly superclusterId: string; readonly slot: number; readonly centre: readonly [number, number, number] }
  | undefined {
  const clusterId =
    target.systemId !== null
      ? groups.starIn.get(target.systemId)?.cluster
      : target.groupId !== undefined && target.groupId !== null && groups.levels.get(target.groupId) === 'cluster'
        ? target.groupId
        : undefined;
  if (clusterId === undefined) return undefined;
  const superclusterId = groups.parentOf.get(clusterId);
  const spot = placement.clusters.get(clusterId);
  if (superclusterId === undefined || spot === undefined) return undefined;
  const slot = (groups.clustersIn.get(superclusterId) ?? []).indexOf(clusterId);
  return slot < 0 ? undefined : { superclusterId, slot, centre: [spot.x, 0, spot.z] };
}
