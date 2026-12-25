/**
 * The stops still to move, one at a time: what the wheel has turned, the mouse notches waiting, and what a long pinch has
 * left once its fingers lifted. The camera follows the wheel meanwhile.
 */
import type { ControllerStage } from './controller-stage';
import type { Steps } from './controller-steps';
import { descend, descentOf } from './descent';
import { clusterToStepIn } from './groups/group-screen';
import { targetKey } from './ladder';
import type { Point } from './outer/friend-field';
import type { GroupsOnScreen, VoyageControl } from './voyage-control';
import { isNotch, turnForStop, wheelTurn as turnOfWheel } from './wheel-steps';

/**
 * The wheel has rested this long (the prototype's 260 ms `settle` timer): what it turned short of a step eases back.
 * Under reduced motion, where the camera does not follow the wheel, a notch moves one stop and then waits this long.
 */
const WHEEL_REST_MS = 260;
/** A stop moved for the wheel or a pinch is given up as never taken by the screen after this long (seconds of frames). */
const MOVE_WAIT_SECONDS = 1.5;
/** While the wheel turns, the camera follows it this far nearer or farther than its stop at most (the pinch's own range). */
const WHEEL_ZOOM = { least: 0.35, most: 3 } as const;

/** The moves of one stage. `groupsTold` is where the groups' centres were last drawn. */
export function createMoves(stage: ControllerStage, steps: Steps, groupsTold: () => GroupsOnScreen | null) {
  const { control, tell, galaxyAt, centre, momentOn, fallOn } = stage;
  const { stepIn, stepOut } = steps;
  let wheelResting = false;
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Moving between stops (Wave 4, part 2). A stop is moved one at a time, by the same `stepIn` and `stepOut` as a key, so
   * Back comes back the same way; the next waits until the screen has taken the last (`sync` brings the new target), and
   * going in, until the camera has landed, as the places to choose from are where it now is.
   */
  let movedFrom: string | null = null;
  /** When (`seconds`) the stop awaited was moved: a screen that has not taken it a while later never will. */
  let movedAt = 0;
  let flyingNow = false;
  const mayMove = (direction: 'in' | 'out') => movedFrom === null && (direction === 'out' || !flyingNow);
  /** Moves one stop `direction` (going in, toward what is under `at`); returns whether it moved. */
  const moveOne = (direction: 'in' | 'out', at: Point): boolean => {
    const from = targetKey(stage.inputs.target);
    const moved =
      direction === 'in'
        ? stepIn(() => descend(stage.inputs.session, stage.inputs.view, stage.anchors, at.x, at.y, galaxyAt()), at)
        : stepOut();
    movedFrom = moved ? from : null;
    movedAt = stage.seconds;
    return moved;
  };
  /** What a long pinch has still to move after its fingers lifted: one stop at a time, toward where they were. */
  let stopsLeft: { readonly direction: 'in' | 'out'; count: number; readonly at: Point } | null = null;
  const moveLeft = () => {
    if (stopsLeft === null || !mayMove(stopsLeft.direction)) return;
    const { direction, at } = stopsLeft;
    if (!moveOne(direction, at)) {
      stopsLeft = null;
      tell(`pinch → nowhere further ${direction}`);
      return;
    }
    if ((stopsLeft.count -= 1) <= 0) stopsLeft = null;
    tell(
      stopsLeft === null
        ? `pinch → the last stop ${direction}`
        : `pinch → ${direction}, ${String(stopsLeft.count)} more`,
    );
  };
  /**
   * What the wheel has turned and not yet moved, as the log of a zoom (more than 0 is out), how many stops it has moved
   * since it last rested, and the zoom it gives the camera meanwhile.
   */
  let wheelTurn = 0;
  let wheelMoved = 0;
  let wheelZoom: VoyageControl['zoom'] = null;
  /** Mouse notches not yet moved, one stop each (more than 0 is out): at most two wait while the screen catches up. */
  let notches = 0;
  /** Moves a stop for each notch waiting, as far as the screen lets it now. */
  const moveNotches = () => {
    while (notches !== 0) {
      const direction = notches > 0 ? 'out' : 'in';
      if (!mayMove(direction)) return;
      if (!moveOne(direction, centre())) {
        notches = 0;
        return;
      }
      notches -= Math.sign(notches);
    }
  };
  /** What a turn in goes toward: the cluster or the place under the middle of the screen, as a pinch's does. */
  const towardAt = (at: Point): string | null => {
    const cluster = clusterToStepIn(stage.inputs.target.stop, groupsTold(), at.x, at.y);
    if (cluster !== undefined) return cluster.id;
    const descent = descentOf(stage.inputs.view, stage.anchors, at.x, at.y, galaxyAt());
    return descent !== null && descent !== 'land' ? descent.focus : null;
  };
  /** Moves a stop for each stop's worth the wheel has turned (as far as the screen lets it now); the camera follows the rest. */
  const turnWheel = () => {
    while (Math.abs(wheelTurn) >= turnForStop(wheelMoved)) {
      const direction = wheelTurn > 0 ? 'out' : 'in';
      if (!mayMove(direction)) break;
      // The step says where it went, or why it went nowhere, on the gesture line.
      if (!moveOne(direction, centre())) {
        wheelTurn = 0;
        break;
      }
      wheelTurn -= Math.sign(wheelTurn) * turnForStop(wheelMoved);
      wheelMoved += 1;
    }
    // The camera follows what is turned and not yet moved; a stop just moved is flown to, then the camera catches up.
    const scale = Math.min(WHEEL_ZOOM.most, Math.max(WHEEL_ZOOM.least, Math.exp(wheelTurn)));
    const zoom = wheelTurn === 0 ? null : { scale, toward: wheelTurn < 0 ? towardAt(centre()) : null };
    if (control.zoom === null || control.zoom === wheelZoom) control.zoom = zoom;
    wheelZoom = zoom;
    // What is left after a stop moved late (the screen was catching up) eases back too, as a turn at rest does.
    if (wheelTurn !== 0 && wheelTimer === undefined) wheelTimer = setTimeout(restWheel, WHEEL_REST_MS);
  };
  /** The wheel rested: short of a stop the camera eases back; a stop still waiting is moved when the screen lets it. */
  const restWheel = () => {
    wheelTimer = undefined;
    if (Math.abs(wheelTurn) < turnForStop(wheelMoved)) {
      wheelTurn = 0;
      wheelMoved = 0;
    }
    turnWheel();
  };
  /** Another gesture or a key takes over: nothing more is moved for the wheel or a pinch, and the wheel's zoom goes. */
  const stopMoving = () => {
    stopsLeft = null;
    notches = 0;
    wheelTurn = 0;
    wheelMoved = 0;
    movedFrom = null;
    if (control.zoom !== null && control.zoom === wheelZoom) control.zoom = null;
    wheelZoom = null;
  };
  return {
    stopMoving,
    /** A frame was drawn, in flight or not: what waited for the screen or the camera moves on. */
    frame(flying: boolean) {
      flyingNow = flying;
      // A stop the screen never took (a step that changed nothing it shows) does not hold what is left forever.
      if (movedFrom !== null && stage.seconds - movedAt > MOVE_WAIT_SECONDS) stopMoving();
      if (Math.abs(wheelTurn) >= turnForStop(wheelMoved)) turnWheel();
      moveNotches();
      moveLeft();
    },
    /** A pinch let go moved its first stop, from the place `from`; the rest of its `stops` follow one by one. */
    pinchMoved(from: string, direction: 'in' | 'out', stops: number, at: Point) {
      movedFrom = from;
      stopsLeft = stops > 1 ? { direction, count: stops - 1, at } : null;
    },
    /** The screen shows another place. */
    placeChanged() {
      // The stop the wheel or a pinch moved has arrived, and the next may follow; a place reached any other way (Back,
      // the rail, a name) ends what they were still to move.
      if (movedFrom !== null) movedFrom = null;
      else stopMoving();
    },
    wheel: (deltaY: number, deltaMode = 0, ctrlKey = false) => {
      // A fall into a black hole or the moment a star becomes a galaxy is on: a notch or a trackpad's pinch is no stop's to take
      // (one would leave the heart and drop the fall), and nothing the wheel was following is left to move.
      if (momentOn() || fallOn()) return;
      // Under reduced motion the camera follows nothing: a notch moves one stop, and the wheel then rests.
      if (stage.inputs.reducedMotion) {
        if (wheelResting || deltaY === 0) return;
        wheelResting = true;
        wheelTimer = setTimeout(() => (wheelResting = false), WHEEL_REST_MS);
        const at = centre();
        if (deltaY < 0)
          stepIn(() => descend(stage.inputs.session, stage.inputs.view, stage.anchors, at.x, at.y, galaxyAt()), at);
        else stepOut();
        return;
      }
      stopsLeft = null;
      if (deltaY === 0) return;
      if (isNotch(deltaY, deltaMode, ctrlKey)) {
        // A notch is a stop, as a key is: a turn the camera was following is let go, and notches the other way cancel.
        if (wheelTurn !== 0) stopMoving();
        notches =
          Math.sign(deltaY) === Math.sign(notches)
            ? Math.max(-2, Math.min(2, notches + Math.sign(deltaY)))
            : Math.sign(deltaY);
        moveNotches();
        return;
      }
      notches = 0;
      const turned = turnOfWheel(deltaY, ctrlKey);
      // A turn the other way starts afresh; one the same way is held to the next stop and one more, so a fling that the
      // screen cannot keep up with queues no more than that.
      // (A turn that has just spent all it had on a stop goes on the same way: it is not a new one.)
      if (wheelTurn * turned < 0) {
        wheelTurn = 0;
        wheelMoved = 0;
      }
      const ahead = turnForStop(wheelMoved) + turnForStop(wheelMoved + 1);
      wheelTurn = Math.max(-ahead, Math.min(ahead, wheelTurn + turned));
      turnWheel();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(restWheel, WHEEL_REST_MS);
    },
    dispose() {
      clearTimeout(wheelTimer);
      wheelTimer = undefined;
      wheelResting = false;
      stopMoving();
    },
  };
}

export type Moves = ReturnType<typeof createMoves>;
