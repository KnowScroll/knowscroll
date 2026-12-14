/**
 * The groups the ship can be drawn into (#1014): at the web the superclusters, at a supercluster its clusters. Above a star
 * every place the ship could go to is a named button over the canvas, never an anchor of the scene, so the stage's anchors
 * hold none of them; these are the same places, at the centres the last frame drew them, as targets the ship pulls toward and
 * is let go over (`ship-gravity.ts`), with the one rule a star has. Where the ship is taken, the stage flies to the group as
 * a tap on its button does (`OuterStop.enterGroup`).
 *
 * Pure and three-free (the controller reaches the main bundle). The set of targets is kept and refilled in place each
 * frame, so a frame at a group stop allocates none.
 */
import type { Stop } from '../ladder';
import { GROUP_SIZE_MAX, pullOf, type Pull } from '../ship-gravity';
import type { ShipTarget } from '../ship-motion';
import type { GroupsOnScreen } from '../voyage-control';

/** The level of group a stop names and lets the ship go to: the web its superclusters, a supercluster its clusters; nothing else. */
export type GroupLevel = 'supercluster' | 'cluster';

/** The level whose centres the stop names. At a cluster the stars are the stage's own anchors, so there is none. */
export const levelNamedAt = (stop: Stop): GroupLevel | null =>
  stop === 'web' ? 'supercluster' : stop === 'supercluster' ? 'cluster' : null;

/** A group the ship could be let go over. */
export interface GroupTarget extends ShipTarget {
  readonly level: GroupLevel;
  readonly pull: Pull;
}

/**
 * How far a group's named button was set from the group's centre (`placeTargets`: buttons that crowd are moved apart and kept off
 * the rail), by group id. The ship is let go over the button a person sees, so a target is the centre as drawn plus this.
 */
export type GroupShifts = ReadonlyMap<string, { readonly dx: number; readonly dy: number }>;

/** What the controller holds: the targets of the frame, and which level an id of them is. */
export interface GroupPulls {
  /**
   * Refills the targets from where the groups were drawn, each moved to where its button stands (`shifts`): only those whose
   * centre is on the stage, as their buttons are (a centre behind the header or off its edge is not a place to reach). The array is the same one each call, and the targets
   * in it are reused; read it before the next call.
   */
  readonly update: (
    seen: GroupsOnScreen | null,
    stop: Stop,
    viewport: { readonly width: number; readonly height: number },
    shifts?: GroupShifts,
  ) => readonly GroupTarget[];
  /** The level of the group with this id among the targets of the last update; undefined for any other place. */
  readonly levelOf: (id: string) => GroupLevel | undefined;
}

interface Slot {
  id: string;
  x: number;
  y: number;
  level: GroupLevel;
  pull: Pull;
}

/** Creates the targets of one stage's ship. */
export function createGroupPulls(): GroupPulls {
  /** The slots made so far; one more is made only when a frame has more groups on the stage than ever before. */
  const slots: Slot[] = [];
  const targets: Slot[] = [];
  /** The pull of a group by its disc's size in whole points: a size is turned into a pull once, so a frame makes none. */
  const pulls = new Map<number, Pull>();
  const pullFor = (radiusPx: number): Pull => {
    const key = Math.min(GROUP_SIZE_MAX, Math.max(0, Math.round(radiusPx)));
    let pull = pulls.get(key);
    if (pull === undefined) {
      pull = pullOf('group', key);
      pulls.set(key, pull);
    }
    return pull;
  };
  return {
    update(seen, stop, viewport, shifts) {
      const level = levelNamedAt(stop);
      let count = 0;
      if (seen !== null && level !== null) {
        for (const group of level === 'supercluster' ? seen.superclusters : seen.clusters) {
          if (group.x < 0 || group.x > viewport.width || group.y < 0 || group.y > viewport.height) continue;
          let slot = slots[count];
          if (slot === undefined) {
            slot = { id: group.id, x: group.x, y: group.y, level, pull: pullFor(group.radiusPx) };
            slots.push(slot);
          }
          const shift = shifts?.get(group.id);
          slot.id = group.id;
          slot.x = group.x + (shift?.dx ?? 0);
          slot.y = group.y + (shift?.dy ?? 0);
          slot.level = level;
          slot.pull = pullFor(group.radiusPx);
          targets[count] = slot;
          count += 1;
        }
      }
      targets.length = count;
      return targets;
    },
    levelOf: (id) => targets.find((target) => target.id === id)?.level,
  };
}
