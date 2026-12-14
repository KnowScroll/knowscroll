import { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { target } from '@knowscroll/design-tokens';
import { BodyTarget, HERE_DOT_ROOM, LABEL_HEIGHT, labelWidth, MapLabel } from '../../scene-parts';
import { CROWDED_TARGET } from '../../space/separate-targets';
import { placeLabels, type LabelRequest } from '../../universe-layout';
import { placeTargets, type Box } from '../rail-stops';
import { DESKTOP_WIDTH, LABEL_BANDS, nameBands, type StageRoom } from '../stage-room';
import type { Stop } from '../ladder';
import { levelNamedAt, type GroupShifts } from './group-pull';
import type { GroupsOnScreen } from '../voyage-control';

/**
 * The names of the groups at the web and supercluster stops (#871): at the web one named button for each supercluster, at a
 * supercluster one for each of its clusters, each at the group's centre as the last frame drew it (the mock: "Tap a name to
 * go to one"). A tap goes to that group. Named buttons over the canvas, never raycasts: the drawing is decoration. At the
 * web the supercluster you are in is "You are here" (the button the whole universe's knot was for an account without groups,
 * and the same test id), not a second button on its spot. At a cluster stop the stars are named as the universe stop names
 * them; this layer has nothing to say there.
 */

/** What the layer reads of the camera's controller: where the groups' centres are on screen, told when they visibly moved. */
export interface GroupsSource {
  readonly groups: () => GroupsOnScreen | null;
  readonly subscribe: (listener: () => void) => () => void;
}

/** The words that say the person's own supercluster at the web: appended to its name. */
const HERE_SUFFIX = 'you are here';
/** How far below a group's centre its name stands, in points. */
const NAME_GAP = 16;
/** A pill's sides take this much more than plain text (`MapLabel`'s pill padding), and the dot of "you are here" more again. */
const PILL_PADDING = 20;

/** Out of reach of assistive technology: the button names it all, and the words only repeat it. */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

/** The accessible name of a group's button. */
export const groupButtonName = (name: string, level: 'supercluster' | 'cluster', here: boolean): string =>
  here ? `You are here: ${name}` : `${name}, a ${level}`;

export function GroupNames({
  source,
  stop,
  flying,
  viewport,
  keepOff,
  room,
  nameOf,
  hereId,
  onGroup,
  onPlaced,
}: {
  readonly source: GroupsSource;
  /** The stop the camera is at (or going to). */
  readonly stop: Stop;
  /** A flight is under way: a tap skips it, so no group is a button now. */
  readonly flying: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  /** The rail's touch boxes: a button keeps off them, as a place's target does. */
  readonly keepOff: readonly Box[];
  readonly room: StageRoom | null;
  /** A group's name, from the read. */
  readonly nameOf: (id: string) => string | undefined;
  /** The supercluster the person is in, "You are here" at the web; null where there is none. */
  readonly hereId: string | null;
  readonly onGroup: (id: string, level: 'supercluster' | 'cluster') => void;
  /**
   * Told where each button stands against its group's centre (buttons that crowd are moved apart), so the ship is let go over
   * the button a person sees; told an empty map when the buttons go.
   */
  readonly onPlaced: (shifts: GroupShifts) => void;
}) {
  const seen = useSyncExternalStore(source.subscribe, source.groups, source.groups);
  const level = levelNamedAt(stop);
  if (seen === null || level === null || flying) return null;
  const list = level === 'supercluster' ? seen.superclusters : seen.clusters;
  // The ones on the stage: a centre behind the header or off its edge is not a button to reach.
  const inside = list.filter(
    (group) => group.x >= 0 && group.x <= viewport.width && group.y >= 0 && group.y <= viewport.height,
  );
  if (inside.length === 0) return null;
  const labelOf = (id: string) => {
    const name = nameOf(id) ?? '';
    return level === 'supercluster' && id === hereId ? `${name} · ${HERE_SUFFIX}` : name;
  };
  // Bodies near each other shrink and step apart so each stays a target of its own, and never under the rail's.
  const targets = new Map(
    placeTargets(
      inside.map((group) => ({ id: group.id, x: group.x, y: group.y, size: target.comfortable })),
      keepOff,
      viewport,
    ).map((box) => [box.id, box]),
  );
  const bands = nameBands(
    viewport.width >= DESKTOP_WIDTH ? LABEL_BANDS.desktop : LABEL_BANDS.phone,
    viewport.height,
    room,
  );
  const requests: LabelRequest[] = inside.map((group) => ({
    id: group.id,
    anchor: { x: group.x, y: group.y },
    clearance: NAME_GAP,
    width:
      level === 'supercluster' && group.id === hereId
        ? labelWidth(labelOf(group.id), PILL_PADDING + HERE_DOT_ROOM)
        : labelWidth(labelOf(group.id)),
    height: LABEL_HEIGHT,
    priority: group.id === hereId ? 2 : 1,
  }));
  const names = new Map(
    placeLabels(
      requests,
      viewport,
      [
        { x: 0, y: 0, width: viewport.width, height: bands.top },
        { x: 0, y: viewport.height - bands.bottom, width: viewport.width, height: bands.bottom },
        ...keepOff,
      ],
      { slide: true },
    ).map((label) => [label.id, label]),
  );
  const shifts: GroupShifts = new Map(
    inside.map((group) => {
      const box = targets.get(group.id)!;
      return [group.id, { dx: box.x - group.x, dy: box.y - group.y }];
    }),
  );
  return (
    <View testID="group-names-layer" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <ReportPlaced shifts={shifts} onPlaced={onPlaced} />
      {inside.map((group) => {
        const box = targets.get(group.id)!;
        const name = names.get(group.id);
        const here = level === 'supercluster' && group.id === hereId;
        return (
          <View key={group.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {name === undefined ? null : (
              <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN}>
                <MapLabel label={name} text={labelOf(group.id)} variant={here ? 'here' : 'plain'} />
              </View>
            )}
            <BodyTarget
              x={box.x}
              y={box.y}
              size={box.size}
              floor={CROWDED_TARGET}
              plain
              label={groupButtonName(nameOf(group.id) ?? '', level, here)}
              onPress={() => onGroup(group.id, level)}
              testID={here ? 'web-here' : `voyage-group-${group.id}`}
            />
          </View>
        );
      })}
    </View>
  );
}

const NO_SHIFTS: GroupShifts = new Map();

/** Tells where the buttons stand while they are drawn, and that they are gone when they stop being. Draws nothing. */
function ReportPlaced({
  shifts,
  onPlaced,
}: {
  readonly shifts: GroupShifts;
  readonly onPlaced: (shifts: GroupShifts) => void;
}) {
  useEffect(() => {
    onPlaced(shifts);
  }, [shifts, onPlaced]);
  useEffect(() => () => onPlaced(NO_SHIFTS), [onPlaced]);
  return null;
}
