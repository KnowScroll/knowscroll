import type { BuiltSpace } from '../../space/scene/build-scene';

/**
 * Draws the bodies of your stars (their suns with their planets and haze, and the forming clouds) at `share` of their
 * built size, about their own centres, as the camera climbs to the web: 1 is as built, and at 0 none is drawn at all, the
 * far field's points included (they shrink with the rest, then go with it). Called after `showOnly`, which sets what is drawn afresh, and again with 1 once, to put everything
 * back. Stations are the stage's flat layer and have no body here.
 */

/** A system id that names no system: `showOnly` of it draws nothing. */
export const NO_SYSTEM = '\u0000web';
/** A body this small is gone: it is hidden, and the far field with it. */
const GONE = 1e-3;

export function drawBodies(space: BuiltSpace, share: number): void {
  if (share <= GONE) {
    space.showOnly(NO_SYSTEM);
    return;
  }
  for (const id of space.places.ids) space.grow(id, share);
  // A map at scale draws most of its stars as the far field's points, which `grow` cannot reach: they shrink with the rest.
  space.scaleFar(share);
  for (const anchor of space.anchors) if (anchor.kind === 'dust') anchor.object.scale.setScalar(share);
}
