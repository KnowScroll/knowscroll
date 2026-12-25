/**
 * The places the ship can be let go over: where each one is and how it pulls, what it is called, and going there. They are
 * everything named on screen and, above a star, the groups' buttons.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { ControllerStage } from './controller-stage';
import { createGroupPulls, type GroupShifts, type GroupTarget } from './groups/group-pull';
import { nameOfGroup } from './groups/group-view';
import { PLACE_PULL, pullOf } from './ship-gravity';
import type { ShipTarget } from './ship-motion';
import { stationSize } from './station-look';
import type { VoyageFrame } from './voyage-control';

/**
 * Docking at a station (the prototype's: "go to one and your ship docks beside it"): a press on a station flies the ship
 * to its side, then the room opens. The dock is this far right of the station's picture and this share of its size up
 * (the prototype's `+ 34`, `- 22` beside a 40-point station), it counts as reached within {@link DOCK_ARRIVED} points,
 * and the room opens after {@link DOCK_SECONDS} whatever the ship has done, so a dock never keeps the room waiting.
 */
const DOCK_RIGHT = 12;
const DOCK_UP = 0.25;
const DOCK_ARRIVED = 6;
export const DOCK_SECONDS = 1.1;

/**
 * Places the ship could be let go over: everything named on screen (a landmark's pennant is not a place), each pulling
 * as its kind and its size on screen say (`ship-gravity.ts`), and the groups the stop names (a supercluster at the web, a
 * cluster at a supercluster: `groups/group-pull.ts`), which are no anchors of the scene.
 */
const shipTargets = (anchors: readonly SpaceAnchor[], groups: readonly GroupTarget[]): ShipTarget[] => {
  const targets: ShipTarget[] = anchors
    .filter((anchor) => anchor.visible && anchor.kind !== 'dust' && anchor.kind !== 'landmark')
    .map((anchor) => ({ id: anchor.id, x: anchor.x, y: anchor.y, pull: pullOf(anchor.kind, anchor.radiusPx) }));
  for (const group of groups) targets.push(group);
  return targets;
};

/** The places of one stage's ship. */
export function createShipPlaces(stage: ControllerStage) {
  const { tell } = stage;
  /** The groups the ship could be let go over, as the last frame drew them (`groups/group-pull.ts`). */
  const groupPulls = createGroupPulls();
  let groupTargets: readonly GroupTarget[] = [];
  /** Where the groups' buttons stand against their centres, told by the stage (`setGroupShifts`). */
  let groupShifts: GroupShifts = new Map();
  /** The ship's targets, with the station it docks at (`dockingAt`, null for none) moved to its side. */
  const targetsOf = (dockingAt: string | null): ShipTarget[] => {
    const targets = shipTargets(stage.anchors, groupTargets);
    if (dockingAt === null) return targets;
    const station = stage.anchors.find((anchor) => anchor.id === dockingAt && anchor.kind === 'station');
    if (station === undefined) return targets;
    const size = stationSize(station.radiusPx);
    return targets.map((target) =>
      target.id === station.id
        ? {
            id: station.id,
            x: station.x + size / 2 + DOCK_RIGHT,
            y: station.y - size * DOCK_UP,
            pull: { ...PLACE_PULL, core: DOCK_ARRIVED },
          }
        : target,
    );
  };
  const nameOf = (id: string | null): string => {
    if (id === null) return 'nothing';
    const index = stage.inputs.placeGroups?.index;
    return (
      stage.anchors.find((anchor) => anchor.id === id)?.name ??
      (groupPulls.levelOf(id) === undefined || index === undefined ? undefined : nameOfGroup(index, id)) ??
      'nothing'
    );
  };
  /** Flies to the place the ship was let go over or drawn into: a station opens its room, as a tap does. */
  const goTo = (id: string, how: string) => {
    const level = groupPulls.levelOf(id);
    if (level !== undefined && stage.inputs.outer) {
      // A supercluster or a cluster: the same flight its named button asks for.
      tell(`ship ${how} ${nameOf(id)}`);
      stage.inputs.outer.enterGroup({ level, id });
      return;
    }
    if (stage.anchors.some((anchor) => anchor.id === id && anchor.kind === 'station')) {
      tell(`ship ${how} opens ${nameOf(id)}`);
      stage.inputs.onStation?.(id);
    } else {
      tell(`ship ${how} ${nameOf(id)}`);
      void stage.inputs.session.focus(id);
    }
  };
  return {
    targetsOf,
    nameOf,
    goTo,
    /** A frame was drawn: the groups are where it drew them. */
    frame(frame: VoyageFrame) {
      groupTargets = groupPulls.update(frame.groups ?? null, stage.inputs.target.stop, frame.size, groupShifts);
    },
    setGroupShifts: (next: GroupShifts) => {
      groupShifts = next;
    },
  };
}

export type ShipPlaces = ReturnType<typeof createShipPlaces>;
