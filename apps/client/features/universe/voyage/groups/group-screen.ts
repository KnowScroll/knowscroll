/**
 * What the groups' centres on screen (`GroupsOnScreen`, told by the driver after each frame) are used for, apart from the
 * drawing: which cluster a step in from a supercluster goes to, and whether the centres moved enough to tell the screen.
 * Pure.
 */
import type { GroupStop } from '../ladder';
import type { GroupOnScreen, GroupsOnScreen } from '../voyage-control';

/** A centre that moved less than this, in layout points, has not moved (the same step the universe's own place uses). */
const MOVED = 0.5;

/** The group whose centre is nearest a point of the screen; nothing for none. */
export function nearestGroup(groups: readonly GroupOnScreen[], x: number, y: number): GroupOnScreen | undefined {
  let best: GroupOnScreen | undefined;
  let bestDistance = Infinity;
  for (const group of groups) {
    const distance = Math.hypot(group.x - x, group.y - y);
    if (distance < bestDistance) {
      best = group;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The cluster one step in from a supercluster goes to: the one nearest the screen's middle, or the pinch's point. Nothing
 * anywhere but at a supercluster (a cluster steps in to a star; the web to its home supercluster, which the controller knows).
 */
export function clusterToStepIn(
  stop: string,
  seen: GroupsOnScreen | null,
  x: number,
  y: number,
): GroupStop | undefined {
  if (stop !== 'supercluster' || seen === null) return undefined;
  const nearest = nearestGroup(seen.clusters, x, y);
  return nearest === undefined ? undefined : { level: 'cluster', id: nearest.id };
}

const listMoved = (told: readonly GroupOnScreen[], next: readonly GroupOnScreen[]): boolean =>
  told.length !== next.length ||
  next.some((group, at) => {
    const before = told[at]!;
    return (
      before.id !== group.id ||
      Math.hypot(group.x - before.x, group.y - before.y) >= MOVED ||
      Math.abs(group.radiusPx - before.radiusPx) >= MOVED
    );
  });

/** Whether the centres have changed enough to tell the screen: a group came or went, or one moved visibly. */
export function groupsMoved(told: GroupsOnScreen | null, next: GroupsOnScreen | null): boolean {
  if (told === null || next === null) return told !== next;
  return listMoved(told.superclusters, next.superclusters) || listMoved(told.clusters, next.clusters);
}
