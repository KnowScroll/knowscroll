/**
 * What the screen listens to: where the last frame drew the universe, the groups and a galaxy's black hole, told only when
 * it moved visibly, and the asks for a new still frame under reduced motion.
 */
import type { ControllerStage } from './controller-stage';
import { groupsMoved } from './groups/group-screen';
import type { GroupsOnScreen, HeartOnScreen, UniverseOnScreen } from './voyage-control';

/** The reported place of the universe is told on only when it moved this far (points) or its fade this much. */
const UNIVERSE_MOVED = 0.5;
const FADE_MOVED = 0.01;

/** The universe's reported place has changed enough to be worth drawing again. */
const moved = (told: UniverseOnScreen, next: UniverseOnScreen): boolean =>
  Math.hypot(next.x - told.x, next.y - told.y) >= UNIVERSE_MOVED ||
  Math.abs(next.radiusPx - told.radiusPx) >= UNIVERSE_MOVED ||
  Math.abs(next.fade - told.fade) >= FADE_MOVED ||
  (next.fade === 1) !== (told.fade === 1) ||
  Math.abs((next.web ?? 0) - (told.web ?? 0)) >= FADE_MOVED ||
  Math.abs((next.bodies ?? 1) - (told.bodies ?? 1)) >= FADE_MOVED ||
  ((next.web ?? 0) === 1) !== ((told.web ?? 0) === 1);

/** The reports of one stage, and who listens to them. */
export function createScreenReports(stage: ControllerStage) {
  /** The universe's place as last told to `subscribe`, and who is listening. */
  let universeTold: UniverseOnScreen | null = null;
  /** The groups' centres as last told. */
  let groupsTold: GroupsOnScreen | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  /** See `VoyageController.stillRedraws`. */
  let stillRedraws = 0;
  /** With reduced motion, asks for the still frame to be drawn again, after the ship was moved where no frame sees it. */
  const redrawStill = () => {
    if (!stage.inputs.reducedMotion) return;
    stillRedraws += 1;
    notify();
  };
  /** The black hole of the galaxy the camera is at, as last told. */
  let heartTold: HeartOnScreen | null = null;
  const tellHeart = (next: HeartOnScreen | null) => {
    const told = heartTold;
    if (
      told === next ||
      (told !== null &&
        next !== null &&
        told.systemId === next.systemId &&
        told.visible === next.visible &&
        Math.abs(told.x - next.x) < 0.5 &&
        Math.abs(told.y - next.y) < 0.5 &&
        Math.abs(told.radiusPx - next.radiusPx) < 0.5 &&
        Math.abs(told.nameShare - next.nameShare) < FADE_MOVED)
    )
      return;
    heartTold = next;
    notify();
  };
  /**
   * Says where the universe is on screen to the layer when it moved visibly, and never while the field is out of it (a
   * ship leaning at the universe stop would otherwise wake the layer every frame). It is told once at each end of the
   * fade, exactly, so the layer is neither left at a hair's opacity nor left mounted.
   */
  const tellUniverse = (next: UniverseOnScreen | null) => {
    const told = universeTold;
    const out = next === null || (next.fade <= 0 && (next.web ?? 0) <= 0);
    const toldOut = told === null || (told.fade <= 0 && (told.web ?? 0) <= 0);
    if (out ? toldOut : !toldOut && !moved(told, next)) return;
    universeTold = next;
    notify();
  };

  /** Says where the groups' centres are on screen to the buttons, when they moved visibly or came or went. */
  const tellGroups = (next: GroupsOnScreen | null) => {
    if (!groupsMoved(groupsTold, next)) return;
    groupsTold = next;
    notify();
  };
  return {
    notify,
    redrawStill,
    tellUniverse,
    tellGroups,
    tellHeart,
    universe: () => (universeTold !== null && universeTold.fade > 0 ? universeTold : null),
    web: () => (universeTold !== null && (universeTold.web ?? 0) > 0 ? universeTold : null),
    bodies: () => universeTold?.bodies ?? 1,
    groups: () => groupsTold,
    heart: () => heartTold,
    stillRedraws: () => stillRedraws,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
