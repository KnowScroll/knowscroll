/**
 * What the trial's stage changes from frame to frame and touch to touch, outside React. This file puts the parts together:
 * what the driver is told (`VoyageControl`), what happens in each frame and in what order, and what a render brings. Each
 * part has one topic and owns its changeable values; what they share is `controller-stage.ts`.
 *
 * - `controller-gestures.ts`: what the fingers do. `controller-keys.ts`: what the keys do.
 * - `controller-steps.ts`: one stop in or out. `controller-moves.ts`: the wheel, and the stops still to move.
 * - `controller-ship.ts`: the ship. `controller-targets.ts`: the places it can go to. `ship-parking.ts`: where it parks.
 * - `controller-field.ts`: the friends' field and the view's lean. `controller-flights.ts`: what is said of a flight.
 * - `controller-reports.ts`: what the screen listens to.
 *
 * All of it reaches the main bundle, so none of it holds three.js: the driver comes in on demand through `voyage-loader.ts`.
 */
import type { GestureResponderEvent, PanResponderInstance } from 'react-native';
import type { loadSpaceRenderer } from '../space/load-space-renderer';
import type { SpaceAnchor } from '../space/space-surface';
import { createFieldLean } from './controller-field';
import { createFlightReports } from './controller-flights';
import { createStageGestures } from './controller-gestures';
import { createStageKeys } from './controller-keys';
import { createMoves } from './controller-moves';
import { createScreenReports } from './controller-reports';
import { createStageShip } from './controller-ship';
import { createControllerStage } from './controller-stage';
import { createSteps } from './controller-steps';
import { createShipPlaces } from './controller-targets';
import type { GroupShifts } from './groups/group-pull';
import { targetKey } from './ladder';
import type { Disc, Point } from './outer/friend-field';
import { createPinchGesture } from './pinch-gesture';
import { createPlayController, type PlayInputs } from './play/play-controller';
import type { DrawnShip } from './ship-motion';
import type {
  GalaxyFallRun,
  GalaxyMomentRun,
  GroupsOnScreen,
  HeartOnScreen,
  UniverseOnScreen,
  VoyageControl,
} from './voyage-control';
import type { VoyageInputs } from './voyage-inputs';
import { loadVoyageRenderer } from './voyage-loader';

export { descend, descentOf } from './descent';
export { homeOf, shipLayoutOf } from './ship-parking';
export type { VoyageInputs } from './voyage-inputs';

/** What the stage holds to run the trial look: its renderer, its gestures and what it is told. */
export interface VoyageController {
  /** The renderer, with the controller's camera driving it, for `SpaceView`'s `load`. */
  readonly load: typeof loadSpaceRenderer;
  readonly responder: PanResponderInstance;
  /** Takes what the screen shows now. Call it after every render. */
  sync(inputs: VoyageInputs): void;
  /** The named points the last frame put on screen. A property, so the stage can hand it on as it is. */
  readonly setAnchors: (anchors: readonly SpaceAnchor[]) => void;
  /**
   * Tells where the groups' named buttons stand against the groups' centres (`GroupNames`: buttons that crowd are moved
   * apart), so a ship let go over a button goes to that button's group. An empty map where no group button is drawn.
   */
  readonly setGroupShifts: (shifts: GroupShifts) => void;
  /** Where the stage is in the window, so a touch can be turned into a point of the stage. */
  setOrigin(x: number, y: number): void;
  /**
   * The wheel (`deltaMode` and `ctrlKey` as the browser gives them; a trackpad's pinch is a wheel with `ctrlKey`): the
   * camera follows it, and each whole step turned moves one stop, so one mouse notch is one stop and a long turn several.
   */
  wheel(deltaY: number, deltaMode?: number, ctrlKey?: boolean): void;
  /** A key the focused map heard. Returns whether it acted on it. */
  key(name: string): boolean;
  /** Where the whole universe was last reported on screen, once the friends' field has any of it in (`fade` above 0); else null. */
  readonly universe: () => UniverseOnScreen | null;
  /** The same report once the web has any of it in (`web` above 0: the web stop's layer, "You are here"); else null. */
  readonly web: () => UniverseOnScreen | null;
  /** Where the groups' centres were last drawn, while a group stop is in play (the named buttons stand there); else null. */
  readonly groups: () => GroupsOnScreen | null;
  /** Where the black hole of the galaxy the camera is at was last drawn (its named button stands there); else null. */
  readonly heart: () => HeartOnScreen | null;
  /**
   * How much of your stars' bodies is drawn, 0 to 1: 1 from the universe stop in, and less as the camera climbs to the
   * web, where they are gone (`web/web-look.ts`). The names, buttons and the ship's targets of a body follow it.
   */
  readonly bodies: () => number;
  /** How far the friends' field has been moved (a screen offset, in points); 0, 0 anywhere but the outer stop. */
  readonly fieldPan: () => Point;
  /**
   * How many times the ship was moved, let go or called home outside a frame with reduced motion, where no loop draws it:
   * the stage draws its still frame again when this changes. Always 0 with motion, which draws every frame.
   */
  readonly stillRedraws: () => number;
  /** Calls `listener` when {@link universe} changes by a visible amount, the field is moved or {@link stillRedraws} changes; returns the way to stop. */
  readonly subscribe: (listener: () => void) => () => void;
  /** The discs the friends' bubbles take on screen: the parked ship keeps off them. Pass `[]` once they are gone. */
  readonly setObstacles: (circles: readonly Disc[]) => void;
  /** Whether a finger took the ship, turned the land or pinched a moment ago: a press now is the end of that, not a tap on bare ground. */
  justGestured(): boolean;
  /**
   * A press on the planet's land that no name took, at the planet stop or on the ground (`bare-tap.ts`): the opened region
   * under it is focused, as its name does; else the globe lands, or bare ground opens the planet's map. The end of a gesture is no tap. A
   * property, so the stage can hand it on.
   */
  readonly tapBare: (event: GestureResponderEvent) => void;
  /** Ends the flight under way at once: the camera is where it was going. A property, so the stage can hand it on. */
  readonly skip: () => void;
  /**
   * The star or planet whose name button a finger, a mouse or the keyboard is on, or null for none: the scene lights it
   * softly (`touch-light.ts`). Under reduced motion it asks for the still frame to be drawn again.
   */
  readonly setLit: (id: string | null) => void;
  /**
   * The moment of promotion that plays now (`galaxy-moment-stage.tsx`), or null once it is over: the driver plays it where the
   * camera rests at that galaxy's stop. Set as it starts and ends, not on every render, so a render never takes it away.
   */
  readonly setGalaxyMoment: (run: GalaxyMomentRun | null) => void;
  /**
   * The fall into a black hole that the stage's layer holds (`galaxy-fall-stage.tsx`), or null once the layer is gone. While the
   * run says it is live the stage takes no touch of its own and its keys are the fall's; the driver holds the camera at the heart.
   */
  readonly setGalaxyFall: (run: GalaxyFallRun | null) => void;
  /**
   * A pointer came down on the stage (the web's own `pointerdown`, which a mouse button sends where the responder's
   * touch start does not): what the wheel or a pinch was still to move is ended, as any new touch ends it.
   */
  readonly interrupt: () => void;
  /**
   * A press on a station: the ship flies to its side and docks, then the room opens (`onStation`). At once with reduced
   * motion, while no ship is there to fly (a flight or a pinch hides it, a hand or a body has it), and on a second press.
   * A property, so the stage can hand it on.
   */
  readonly dock: (stationId: string) => void;
  /** Stops what the controller started outside React (the wheel's rest timer). Call it when the stage goes. */
  dispose(): void;
}

/**
 * Everything the trial's stage changes from frame to frame and touch to touch, outside React: the driver's control, the
 * ship's motion, and the stage's own gestures (a finger on the ship flies it, one finger elsewhere turns what is in
 * front of you, two fingers pinch one stop in or out; a short press is left to the named buttons beneath).
 */
export function createVoyageController(first: VoyageInputs): VoyageController {
  const control: VoyageControl = {
    target: first.target,
    turn: first.turn,
    planet: first.planet,
    siblings: first.siblings,
    reducedMotion: first.reducedMotion,
    universeFocus: first.universeFocus,
    ...(first.wholeReach === undefined ? {} : { wholeReach: first.wholeReach }),
    web: first.web === true,
    systemFocus: first.systemFocus,
    lean: { x: 0, y: 0 },
    zoom: null,
    skips: 0,
    lit: null,
    fallIn: first.fallIn ?? null,
    birth: first.birth ?? null,
    globeRoom: first.globeRoom ?? null,
    placeGroups: first.placeGroups ?? null,
    galaxyWorlds: first.galaxyWorlds ?? null,
    galaxyMoment: null,
    galaxyFall: null,
    // Where play is offered the motes exist from the first frame, so the driver builds them with the scene.
    starPlay: null,
    motes: first.play === true ? { stir: null } : null,
    afterFrame: (frame): DrawnShip => {
      gestures.frame(frame);
      stage.seconds += frame.dt;
      pinch.frame(frame.dt, frame.flying);
      moves.frame(frame.flying);
      playing.frame(frame.dt, frame.flying, frame.sun ?? null);
      const targets = ship.frame(frame);
      control.lean = field.leanOf(ship.lean(), frame.dt);
      stage.inputs.onMotion?.({ thrust: frame.thrust ?? 0, entry: frame.entry ?? 0 });
      reports.tellUniverse(frame.universe ?? null);
      reports.tellGroups(frame.groups ?? null);
      reports.tellHeart(frame.heart ?? null);
      flights.frame(frame);
      if (!ship.tellPull() && pinch.pinching() && frame.flying) tell('pinch · hurrying the flight to its stop');
      return ship.drawn(targets);
    },
  };
  const stage = createControllerStage(control, first);
  const { tell, galaxyAt } = stage;
  const reports = createScreenReports(stage);
  const { redrawStill } = reports;
  const flights = createFlightReports(stage, first.target);
  const pinch = createPinchGesture(control);
  const places = createShipPlaces(stage);
  const ship = createStageShip(stage, { pinch, places, flights, redrawStill });
  const field = createFieldLean(stage, reports.notify, ship.lean);
  const steps = createSteps(stage, field, reports.groups);
  const moves = createMoves(stage, steps, reports.groups);
  /** What the play reads, made again only when the screen's inputs change (it is read every frame). */
  let playRead: { readonly from: VoyageInputs; readonly inputs: PlayInputs } | null = null;
  const noPlanets = () => [];
  const playing = createPlayController(
    control,
    () => {
      const { inputs } = stage;
      if (playRead?.from !== inputs)
        playRead = {
          from: inputs,
          inputs: {
            play: inputs.play === true,
            stop: inputs.target.stop,
            // A topic of a galaxy is one of its stars, which the play has no sun or planets to move at.
            systemId:
              inputs.target.stop === 'star' && galaxyAt()?.galaxies.has(inputs.target.systemId ?? '') !== true
                ? inputs.target.systemId
                : null,
            size: inputs.size,
            reducedMotion: inputs.reducedMotion,
            planetsOf: inputs.planetsOf ?? noPlanets,
            birth: inputs.birth ?? null,
          },
        };
      return playRead.inputs;
    },
    () => stage.anchors,
    redrawStill,
    tell,
  );
  const gestures = createStageGestures(stage, {
    ship,
    field,
    steps,
    moves,
    pinch,
    playing,
    groupsTold: reports.groups,
  });
  const key = createStageKeys(stage, { ship, field, steps, moves, playing });
  return {
    load: loadVoyageRenderer(control),
    responder: gestures.responder,
    sync(next) {
      if (targetKey(next.target) !== targetKey(stage.inputs.target)) {
        ship.placeChanged();
        // A pinch's zoom has done its work: the flight leaves from where it left the camera.
        pinch.targetChanged();
        playing.placeChanged();
        moves.placeChanged();
        // The field starts from where it was drawn at rest each time the stop is entered.
        if (next.target.stop === 'outer') field.rest();
        flights.asked(next.target);
        if (next.reducedMotion) next.onCut?.('cut');
      }
      // Reduced motion turned on: no frame will settle a spring or bring the docking ship in.
      if (next.reducedMotion && !stage.inputs.reducedMotion) {
        playing.placeChanged();
        if (ship.isDocking()) {
          stage.inputs = next;
          ship.openDock('reduced motion → opens');
        }
      }
      stage.inputs = next;
      ship.tellLoose();
      ship.recentre(next.recentreRun);
      control.target = next.target;
      control.turn = next.turn;
      control.planet = next.planet;
      control.siblings = next.siblings;
      control.reducedMotion = next.reducedMotion;
      control.universeFocus = next.universeFocus;
      control.wholeReach = next.wholeReach;
      control.web = next.web === true;
      control.systemFocus = next.systemFocus;
      control.fallIn = next.fallIn ?? null;
      control.birth = next.birth ?? null;
      control.globeRoom = next.globeRoom ?? null;
      control.placeGroups = next.placeGroups ?? null;
      control.galaxyWorlds = next.galaxyWorlds ?? null;
    },
    setAnchors(next) {
      stage.anchors = next;
    },
    setGroupShifts: places.setGroupShifts,
    setOrigin: gestures.setOrigin,
    wheel: moves.wheel,
    key,
    universe: reports.universe,
    web: reports.web,
    bodies: reports.bodies,
    groups: reports.groups,
    heart: reports.heart,
    fieldPan: field.fieldPan,
    stillRedraws: reports.stillRedraws,
    subscribe: reports.subscribe,
    setObstacles: ship.setObstacles,
    justGestured: gestures.justGestured,
    tapBare: gestures.tapBare,
    setLit(id) {
      if (control.lit === id) return;
      control.lit = id;
      redrawStill();
    },
    setGalaxyMoment(run) {
      control.galaxyMoment = run;
    },
    setGalaxyFall(run) {
      if (control.galaxyFall === run) return;
      control.galaxyFall = run;
      // The fall begins only from a frame it has been told of; under reduced motion one is drawn only when asked for.
      redrawStill();
    },
    skip() {
      control.skips += 1;
      stage.inputs.onCut?.('skip');
    },
    interrupt: moves.stopMoving,
    dock: ship.dock,
    dispose() {
      playing.dispose();
      moves.dispose();
      ship.dispose();
    },
  };
}
