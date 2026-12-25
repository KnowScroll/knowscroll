/**
 * What each key does on the focused map: the arrows look round, + and - move a stop, W A S D fly the ship, and the play, the
 * map and the ship's sheet have theirs.
 */
import type { FieldLean } from './controller-field';
import type { Moves } from './controller-moves';
import type { StageShip } from './controller-ship';
import type { ControllerStage } from './controller-stage';
import type { Steps } from './controller-steps';
import { descend } from './descent';
import type { PlayController } from './play/play-controller';

/** Keys that only change another key: pressing one does not stop what the wheel or a pinch is still moving. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab']);
/**
 * The keys that fly the ship, and which way: W A S D, as games use them, since the arrows turn the view. The prototype
 * has no key for the ship; a person who cannot drag needs one.
 */
const SHIP_KEYS: Readonly<Record<string, readonly [number, number]>> = {
  w: [0, -1],
  a: [-1, 0],
  s: [0, 1],
  d: [1, 0],
};
/** The key that opens the map of the whole planet, at the ground. */
const MAP_KEY = 'm';
/** The key that opens "Your ship", as a tap on the ship does (your own Universe only). */
const SHIP_SHEET_KEY = 'y';
/** An arrow key turns the view, or at the outer stop moves the field, this far a press, in points. */
const KEY_PAN = 60;

/** What the keys move. */
interface KeyHost {
  readonly ship: StageShip;
  readonly field: FieldLean;
  readonly steps: Steps;
  readonly moves: Moves;
  readonly playing: PlayController;
}

/** The keys of one stage: hears a key and returns whether it acted on it. */
export function createStageKeys(stage: ControllerStage, { ship, field, steps, moves, playing }: KeyHost) {
  const { control, galaxyAt, centre, atOuterStop, atWebStop, momentOn, fallOn } = stage;
  const { stepIn, stepOut } = steps;
  return (name: string): boolean => {
    // The moment a star becomes a galaxy is on: the keys are not the stage's (Escape is Back's, which skips it).
    if (momentOn()) return false;
    // A fall into a black hole runs: the arrows look round inside it, and no other key is the stage's meanwhile.
    if (fallOn()) return control.galaxyFall?.key(name) === true;
    if (!MODIFIER_KEYS.has(name)) moves.stopMoving();
    const { session, view } = stage.inputs;
    const at = centre();
    // Built on the turn the last key asked for, not the last render's: a held arrow repeats faster than the screen
    // re-renders, and every press has to count.
    const turnBy = (dx: number, dy: number) => {
      control.turn = { x: control.turn.x + dx, y: control.turn.y + dy };
      session.camera({ ...control.turn, scale: 1 });
    };
    // Past the rim the arrows look round: ← slides the field right, as the drag that turns the view elsewhere does. They
    // move the field, not the stored camera. At the web they turn nothing: the web has no field, and the stored camera is
    // the view of your first stars.
    const lookBy = (dx: number, dy: number) =>
      atOuterStop()
        ? field.moveField({ x: field.movedBy().x - dx, y: field.movedBy().y - dy })
        : atWebStop()
          ? undefined
          : turnBy(dx, dy);
    const down = () => stepIn(() => descend(session, view, stage.anchors, at.x, at.y, galaxyAt()), at);
    const actions: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => lookBy(-KEY_PAN, 0),
      ArrowRight: () => lookBy(KEY_PAN, 0),
      ArrowUp: () => lookBy(0, -KEY_PAN),
      ArrowDown: () => lookBy(0, KEY_PAN),
      '+': down,
      '=': down,
      '-': () => void stepOut(),
      Home: () => void session.focusLast(),
    };
    if (name.toLowerCase() === MAP_KEY && stage.inputs.onMap !== undefined) {
      stage.inputs.onMap();
      return true;
    }
    if (name.toLowerCase() === SHIP_SHEET_KEY) return ship.openShipSheet();
    if (playing.key(name)) return true;
    const shipKey = name.length === 1 ? SHIP_KEYS[name.toLowerCase()] : undefined;
    if (shipKey !== undefined) return ship.flyShipBy(shipKey[0], shipKey[1]);
    const action = Object.hasOwn(actions, name) ? actions[name] : undefined;
    action?.();
    return action !== undefined;
  };
}
