/**
 * What the fingers on the stage do: one on the ship flies it, one on a body of the play moves it, one elsewhere turns what is
 * in front of you, two pinch, and a press on bare land is a tap. What a change of fingers means is `stage-touches.ts`.
 */
import { PanResponder, type GestureResponderEvent } from 'react-native';
import { bareTapOf } from './bare-tap';
import type { FieldLean } from './controller-field';
import type { Moves } from './controller-moves';
import type { StageShip } from './controller-ship';
import type { ControllerStage } from './controller-stage';
import type { Steps } from './controller-steps';
import { descentOf, goDown } from './descent';
import { clusterToStepIn } from './groups/group-screen';
import { targetKey } from './ladder';
import type { Point } from './outer/friend-field';
import { PINCH_STEP, type PinchGesture } from './pinch-gesture';
import type { PlayController } from './play/play-controller';
import { createStageTouches, type Finger, type StageGesture } from './stage-touches';
import type { GroupsOnScreen, VoyageFrame } from './voyage-control';
import { pinchStops } from './wheel-steps';

/** A drag has to move this far before it turns the view; a shorter press is a tap on whatever is under it. */
const DRAG_START = 8;
/**
 * A press this soon after a finger last took the ship, turned the land or pinched is the end of that gesture, not a tap on
 * bare ground: a browser sends a click when a pointer is lifted over the element it went down on, even after a drag.
 */
const AFTER_GESTURE_MS = 350;

/** The responder's record of the touches under way (React Native's and react-native-web's `touchHistory`). */
interface TouchHistory {
  readonly indexOfSingleActiveTouch: number;
  readonly touchBank: readonly (
    | {
        readonly touchActive: boolean;
        readonly startPageX: number;
        readonly startPageY: number;
        readonly startTimeStamp: number;
        readonly currentTimeStamp: number;
      }
    | undefined
  )[];
}

/** What the fingers move. */
interface GestureHost {
  readonly ship: StageShip;
  readonly field: FieldLean;
  readonly steps: Steps;
  readonly moves: Moves;
  readonly pinch: PinchGesture;
  readonly playing: PlayController;
  /** Where the groups' centres were last drawn. */
  readonly groupsTold: () => GroupsOnScreen | null;
}

/** The gestures of one stage. */
export function createStageGestures(stage: ControllerStage, host: GestureHost) {
  const { tell, galaxyAt, atOuterStop, atWebStop, momentOn, fallOn } = stage;
  const { ship, field, moves, pinch, playing, groupsTold } = host;
  const { stepIn, stepOut } = host.steps;
  const { stopMoving } = moves;
  const touches = createStageTouches();
  /** Where the stage is in the window. */
  let origin = { x: 0, y: 0 };
  /** Which opened region's land is under a point of the screen, and where the globe is, as the last frame drew them. */
  let regionAtLast: VoyageFrame['regionAt'];
  let globeLast: VoyageFrame['globe'] = null;
  /** Where the finger the stage took came down, and how long it rested there before moving: what the play asks about. */
  let downAt: Point | null = null;
  let restedMs = 0;
  let startTurn = { x: 0, y: 0 };
  let startPan: Point = { x: 0, y: 0 };
  /**
   * Where a pinch in would go: what was under the fingers when they came down. It is chosen then, because the camera
   * zooms toward it as they spread and everything else moves on screen.
   */
  let pinchDescent: ReturnType<typeof descentOf> = null;
  /** Where the fingers of the pinch in progress came down, for a step in from a supercluster (the cluster nearest them). */
  let pinchAt: Point = { x: 0, y: 0 };
  const local = (event: GestureResponderEvent) => ({
    x: event.nativeEvent.pageX - origin.x,
    y: event.nativeEvent.pageY - origin.y,
  });
  const fingersOf = (event: GestureResponderEvent): Finger[] =>
    event.nativeEvent.touches.map((touch) => ({
      id: String(touch.identifier),
      x: touch.pageX - origin.x,
      y: touch.pageY - origin.y,
    }));

  /**
   * Where the one finger the stage has just taken came down, and how long it rested before the move that gave the stage
   * the touch, from the responder's own record of the touch. The stage takes a touch only once it has moved (so a short
   * press stays the buttons'), and a mouse on the web never asks the stage at its start: the record is the one place
   * that knows both.
   */
  const startOfTouch = (event: GestureResponderEvent): { at: Point; restedMs: number } | null => {
    const history = (event as GestureResponderEvent & { readonly touchHistory?: TouchHistory }).touchHistory;
    const record = history?.touchBank[history.indexOfSingleActiveTouch];
    if (record === undefined || !record.touchActive) return null;
    return {
      at: { x: record.startPageX - origin.x, y: record.startPageY - origin.y },
      restedMs: Math.max(0, record.currentTimeStamp - record.startTimeStamp),
    };
  };

  const times = (ratio: number) => `×${ratio.toFixed(2)}`;
  let gesturedAt = Number.NEGATIVE_INFINITY;
  const justGestured = () => performance.now() - gesturedAt < AFTER_GESTURE_MS;
  const act = (gesture: StageGesture) => {
    gesturedAt = performance.now();
    // A new touch takes over from what a wheel or a pinch was still moving.
    if (
      gesture.kind === 'ship-take' ||
      gesture.kind === 'grab' ||
      gesture.kind === 'turn-begin' ||
      gesture.kind === 'pinch-begin'
    )
      stopMoving();
    switch (gesture.kind) {
      case 'ship-take':
        ship.take(gesture.at);
        return;
      case 'ship-move':
        ship.follow(gesture.at);
        return;
      case 'ship-let-go':
        ship.fingerLifted(gesture.moved);
        return;
      case 'ship-home':
        ship.touchTaken();
        return;
      case 'grab':
        playing.begin(gesture.what);
        return;
      case 'grab-move':
        playing.move(gesture.dx, gesture.dy, gesture.at);
        return;
      case 'grab-let-go':
        playing.letGo();
        return;
      case 'turn-begin':
        startTurn = { x: stage.inputs.turn.x, y: stage.inputs.turn.y };
        startPan = field.movedBy();
        ship.viewTurned();
        return;
      case 'turn':
        // Past the rim a drag moves the field with the finger, and nothing is stored. At the web there is no field: a turn
        // made out there would still be there at your first stars, so it is not made.
        if (atOuterStop()) {
          field.moveField({ x: startPan.x + gesture.dx, y: startPan.y + gesture.dy });
          return;
        }
        if (atWebStop()) return;
        stage.inputs.session.camera({ x: startTurn.x - gesture.dx, y: startTurn.y - gesture.dy, scale: 1 });
        return;
      case 'pinch-begin':
        ship.viewPinched();
        // A pinch a finger landed again on carries on toward the place it was going to.
        if (!gesture.resumes) {
          pinchDescent = descentOf(stage.inputs.view, stage.anchors, gesture.between.x, gesture.between.y, galaxyAt());
          pinchAt = { x: gesture.between.x, y: gesture.between.y };
        }
        // At a supercluster a pinch in goes toward the cluster under the fingers; elsewhere toward a star or planet.
        pinch.begin(
          gesture.spread,
          clusterToStepIn(stage.inputs.target.stop, groupsTold(), pinchAt.x, pinchAt.y)?.id ??
            (pinchDescent !== null && pinchDescent !== 'land' ? pinchDescent.focus : null),
        );
        tell(`pinch ${times(pinch.ratio())}`);
        return;
      case 'pinch-move':
        // The camera follows the fingers (the prototype's `zoomTo`); with reduced motion it only moves on release.
        pinch.move(gesture.spread, !stage.inputs.reducedMotion);
        tell(`pinch ${times(pinch.ratio())}`);
        return;
      case 'pinch-pause':
        tell(`pinch ${times(pinch.ratio())} · a finger lifted`);
        return;
      case 'pinch-end': {
        const ratio = pinch.ratio();
        // A long pinch crosses a stop for each whole step it spread or closed: the first now, the rest one by one once the
        // screen has taken each (`controller-moves.ts`). Under reduced motion it moves one, as a key does.
        const stops = stage.inputs.reducedMotion ? 1 : Math.max(1, pinchStops(ratio));
        const from = targetKey(stage.inputs.target);
        const outcome = pinch.end((direction) => {
          const moved =
            direction === 'in' ? stepIn(() => goDown(stage.inputs.session, pinchDescent), pinchAt) : stepOut();
          if (moved) moves.pinchMoved(from, direction, stops, pinchAt);
          return moved;
        });
        const many = stops > 1 && (outcome === 'in' || outcome === 'out') ? `, ${String(stops)} stops` : '';
        tell(`pinch ${times(ratio)} → ${outcome}${many} (a stop is ${times(PINCH_STEP)})`);
        return;
      }
      case 'pinch-cancel':
        pinch.cancel();
        tell('pinch taken away');
        return;
    }
  };

  const feed = (fingers: readonly Finger[]) => {
    const gestures = touches.update(
      fingers,
      ship.picks,
      // What was under the finger when it came down, not where the stage took the touch (8 points on): a planet is small.
      (at) => playing.grab(downAt ?? at, restedMs),
    );
    for (const gesture of gestures) act(gesture);
  };

  // Every change of fingers goes to `touches`, which follows each finger by its id: a finger landing (grant, start),
  // moving, or lifting (end; release once the last one has).
  const responder = PanResponder.create({
    // A finger on the ship takes it at once, before a button under it can; so does a second finger, for a pinch.
    onStartShouldSetPanResponderCapture: (event) => {
      // Any finger on the stage, a name's or the rail's as well, ends what is still to move: no stop changes under it.
      stopMoving();
      // The moment a star becomes a galaxy is on: its Skip chip and its tap area are the stage's only touch, and a ship parked
      // under them must not take the finger (it would open its sheet over the moment).
      if (momentOn() || fallOn()) return false;
      if (event.nativeEvent.touches.length >= 2) return true;
      return ship.picks(local(event));
    },
    onMoveShouldSetPanResponderCapture: (event, gesture) =>
      !momentOn() &&
      !fallOn() &&
      (event.nativeEvent.touches.length >= 2 || Math.abs(gesture.dx) + Math.abs(gesture.dy) > DRAG_START),
    onPanResponderGrant: (event) => {
      const start = startOfTouch(event);
      downAt = start?.at ?? null;
      restedMs = start?.restedMs ?? 0;
      feed(fingersOf(event));
    },
    onPanResponderStart: (event) => feed(fingersOf(event)),
    onPanResponderMove: (event) => feed(fingersOf(event)),
    onPanResponderEnd: (event) => feed(fingersOf(event)),
    onPanResponderRelease: () => {
      // The stage only ever has a touch that became a gesture: letting go ends one, however long it was held still first.
      gesturedAt = performance.now();
      feed([]);
    },
    onPanResponderTerminate: () => {
      for (const gesture of touches.cancel()) act(gesture);
    },
    onPanResponderTerminationRequest: () => touches.mode() !== 'ship',
  });
  return {
    responder,
    justGestured,
    setOrigin: (x: number, y: number) => {
      origin = { x, y };
    },
    /** A frame was drawn: what a tap is on is what it drew. */
    frame(frame: VoyageFrame) {
      regionAtLast = frame.regionAt;
      globeLast = frame.globe;
    },
    /** See `VoyageController.tapBare`. */
    tapBare: (event: GestureResponderEvent) => {
      if (justGestured()) return;
      // A press with no point (a keyboard's) is on no land: it is bare ground.
      const { pageX, pageY } = event.nativeEvent;
      const at = Number.isFinite(pageX) && Number.isFinite(pageY) ? local(event) : null;
      const regionId = at === null ? null : (regionAtLast?.(at.x, at.y) ?? null);
      const onGlobe =
        at !== null && globeLast !== null && Math.hypot(at.x - globeLast.x, at.y - globeLast.y) <= globeLast.radiusPx;
      const tap = bareTapOf(stage.inputs.target.stop, regionId, {
        mapOpens: stage.inputs.onMap !== undefined,
        onGlobe,
      });
      if (tap.kind === 'region') void stage.inputs.session.focus(tap.id);
      else if (tap.kind === 'land') void stage.inputs.session.land();
      else if (tap.kind === 'map') stage.inputs.onMap?.();
    },
  };
}
