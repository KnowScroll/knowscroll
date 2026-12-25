/** Where each name on the sky or the ground is written beside its place, so that none covers another. */
import { GROUND_LABEL, groundLabelWidth, HERE_DOT_ROOM, LABEL_HEIGHT, labelWidth } from '../scene-parts';
import type { SpaceAnchor } from '../space/space-surface';
import { placeLabels, type LabelRequest } from '../universe-layout';
import type { Point } from './outer/friend-field';
import type { Box } from './rail-stops';
import { GROUND_SIZE, shipBoxOf } from './ship-ground';
import { DESKTOP_WIDTH, LABEL_BANDS, nameBands, type StageRoom } from './stage-room';
import { stationSize } from './station-look';

/** How far below a region's point its name sits, in points. */
const REGION_NAME_GAP = 14;
/** The "you are here" pill sits this far below its region's point, just under the ship standing there. */
const HERE_GAP = 6;
/** A region's name is a pill: its sides take this much more than plain text (`MapLabel`'s pill padding). */
const PILL_PADDING = 20;
/** A body's name sits this far below its edge, in points ... */
const BODY_NAME_GAP = 6;
/** ... counted from at least this radius, so a tiny body's name still clears its button. */
const MIN_BODY_RADIUS = 6;

/** A box no name may cover: the square round a body, `share` of its radius out from its middle. */
export const squareAround = (anchor: SpaceAnchor, share: number) => {
  const reach = Math.max(anchor.radiusPx, MIN_BODY_RADIUS) * share;
  return { x: anchor.x - reach, y: anchor.y - reach, width: 2 * reach, height: 2 * reach };
};

/** A place's name, with what its station says on the map ("6 of 7 · Reel live"), as the old map shows it. */
const captioned = (anchor: SpaceAnchor): string =>
  anchor.mapCaption === undefined ? anchor.name : `${anchor.name} · ${anchor.mapCaption}`;

/**
 * The names of the places on screen, placed so that none covers another or the header and chips: each tries below,
 * above, right and left of its place, and a name with no free spot is left out until the camera comes closer (its
 * button keeps the name for a screen reader). The place the camera is at is placed first, then planets, systems and
 * regions, then rooms.
 */
export function placeNames(
  anchors: readonly SpaceAnchor[],
  size: { readonly width: number; readonly height: number },
  focusId: string | null,
  hereId: string | null,
  hereAt: Point | null,
  ground: boolean,
  keepOff: readonly Box[],
  room: StageRoom | null = null,
) {
  const bands = nameBands(size.width >= DESKTOP_WIDTH ? LABEL_BANDS.desktop : LABEL_BANDS.phone, size.height, room);
  const here = hereId === null ? undefined : anchors.find((anchor) => anchor.id === hereId);
  const requests: LabelRequest[] = anchors.map((anchor) => ({
    id: anchor.id,
    // The pill hangs under the ship, which is over its region's point or, once the view has turned away, wherever it stands.
    anchor: anchor.id === hereId && hereAt !== null ? hereAt : { x: anchor.x, y: anchor.y },
    clearance:
      anchor.id === hereId
        ? HERE_GAP
        : anchor.kind === 'region'
          ? REGION_NAME_GAP
          : anchor.kind === 'station'
            ? stationSize(anchor.radiusPx) / 2 + BODY_NAME_GAP
            : Math.max(anchor.radiusPx, MIN_BODY_RADIUS) + BODY_NAME_GAP,
    width:
      anchor.id === hereId
        ? labelWidth(writtenName(anchor, hereId), PILL_PADDING + HERE_DOT_ROOM)
        : ground && anchor.kind === 'region'
          ? groundLabelWidth(writtenName(anchor, hereId))
          : labelWidth(writtenName(anchor, hereId)),
    height: ground && anchor.kind === 'region' && anchor.id !== hereId ? GROUND_LABEL.height : LABEL_HEIGHT,
    priority: (anchor.id === hereId ? 8 : 0) + (anchor.id === focusId ? 6 : 0) + (anchor.kind === 'station' ? 0 : 1),
  }));
  return new Map(
    placeLabels(requests, size, [
      { x: 0, y: 0, width: size.width, height: bands.top },
      { x: 0, y: size.height - bands.bottom, width: size.width, height: bands.bottom },
      ...keepOff,
      // ... and off the landed ship: the pill hangs under it, and where there is no room below it is left out, never set on it.
      ...(here === undefined ? [] : [shipBoxOf(hereAt ?? here, GROUND_SIZE)]),
    ]).map((label) => [label.id, label]),
  );
}

/** The name written beside a place: the region the ship stands on says so, as the prototype's pill does. */
export const writtenName = (anchor: SpaceAnchor, hereId: string | null): string =>
  anchor.id === hereId ? `${anchor.name} · you are here` : captioned(anchor);
