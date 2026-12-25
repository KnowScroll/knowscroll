/**
 * Where one stop down goes from what is in view: toward the place nearest a point of the screen. Pure and three-free.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import type { GalaxyAt } from './ladder';

/** The nearest visible anchor of one of `kinds` to a point on screen. */
function nearestAnchor(anchors: readonly SpaceAnchor[], kinds: readonly SpaceAnchor['kind'][], x: number, y: number) {
  let best: SpaceAnchor | undefined;
  let bestDistance = Infinity;
  for (const anchor of anchors) {
    if (!anchor.visible || !kinds.includes(anchor.kind)) continue;
    const distance = Math.hypot(anchor.x - x, anchor.y - y);
    if (distance < bestDistance) {
      best = anchor;
      bestDistance = distance;
    }
  }
  return best;
}

/** Where one stop down goes from `view`, toward a point: the system or planet nearest it, the ground, or nowhere. */
export function descentOf(
  view: UniverseView,
  anchors: readonly SpaceAnchor[],
  x: number,
  y: number,
  galaxy: GalaxyAt | null = null,
): { readonly focus: string } | 'land' | null {
  if (view.kind === 'universe') {
    const system = nearestAnchor(anchors, ['system'], x, y);
    return system === undefined ? null : { focus: system.id };
  }
  if (view.kind === 'system') {
    // Down from a galaxy is the star (a topic) nearest the point; its black hole's inside is the fall's, not a step.
    if (galaxy?.galaxies.has(view.system.objectId) === true) {
      const star = galaxy.heart ? undefined : nearestAnchor(anchors, ['system'], x, y);
      return star === undefined ? null : { focus: star.id };
    }
    const planet = nearestAnchor(anchors, ['planet'], x, y);
    return planet === undefined ? null : { focus: planet.id };
  }
  // A topic of a galaxy goes down to the planet (a facet) nearest the point, and has no ground below that.
  if (galaxy?.galaxies.has(view.planet.parentId) === true) {
    const facet = view.selectedRegion === undefined ? nearestAnchor(anchors, ['planet'], x, y) : undefined;
    return facet === undefined ? null : { focus: facet.id };
  }
  return view.landed ? null : 'land';
}

/** Goes one stop down as {@link descentOf} says. Returns whether it moved. */
export function goDown(session: UniverseMapSession, descent: ReturnType<typeof descentOf>): boolean {
  if (descent === null) return false;
  return descent === 'land' ? session.land() : session.focus(descent.focus);
}

/** One stop down, toward what is under a point: a system, a planet of the star, the ground of the planet. Returns whether it moved. */
export function descend(
  session: UniverseMapSession,
  view: UniverseView,
  anchors: readonly SpaceAnchor[],
  x: number,
  y: number,
  galaxy: GalaxyAt | null = null,
): boolean {
  return goDown(session, descentOf(view, anchors, x, y, galaxy));
}
