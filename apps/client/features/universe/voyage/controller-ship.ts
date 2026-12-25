/**
 * The ship: its motion each frame, the hand or the keys that hold it, its dock at a station, and what the screen is told of
 * it. The motion's own rules are `ship-motion.ts`; the places it can go to are `controller-targets.ts`.
 */
import type { ControllerStage } from './controller-stage';
import type { FlightReports } from './controller-flights';
import { DOCK_SECONDS, type ShipPlaces } from './controller-targets';
import { groundHome, NOWHERE, standsOf, type Stands } from './ground-home';
import type { Disc, Point } from './outer/friend-field';
import type { PinchGesture } from './pinch-gesture';
import { depthLook, depthOf, easeDolly, flatLook } from './ship-depth';
import { PLACE_PULL } from './ship-gravity';
import { footOf } from './ship-ground';
import {
  arrival,
  drawn,
  HOLD_CAPTURE_SECONDS,
  initialShip,
  landShip,
  pickShip,
  recentreShip,
  releaseShip,
  stepShip,
  takenFromFinger,
  type DrawnShip,
  type ShipHome,
  type ShipState,
  type ShipTarget,
} from './ship-motion';
import { avoidOf, homeOf, PARKED_SIZE, shipBoundsOf, shipLayoutOf, standsOn } from './ship-parking';
import type { VoyageFrame } from './voyage-control';

/**
 * Each press moves the ship this far, in points; a held key repeats. With reduced motion there is no spring to carry the
 * ship, so this is the whole move: two thirds of the ship's own length (`PARKED_SIZE`), enough to be seen in a still frame
 * and fine enough to aim, and a held key (some 30 repeats a second) still crosses a phone in a second or two.
 */
const SHIP_KEY_STEP = 22;
/** The ship flown by keys is let go this long after the last of them, as a lifted finger lets it go. */
const SHIP_KEY_LET_GO_MS = 700;
/** The view leans by at most this share of its short side (the prototype's `LM = min(W, H) * 0.3`). */
const LEAN_LIMIT = 0.3;
/** The ship is present enough to be named under (and so to be standing anywhere) above this share. */
const PRESENT_VIS = 0.9;
/** A pill that has moved less than this, in points, has not moved. */
const STANDS_STEP = 2;

/** What the ship needs of the other parts of its controller. */
interface ShipHost {
  readonly pinch: PinchGesture;
  readonly places: ShipPlaces;
  readonly flights: FlightReports;
  /** With reduced motion, asks for the still frame to be drawn again, after the ship was moved where no frame sees it. */
  readonly redrawStill: () => void;
}

/** The ship of one stage. */
export function createStageShip(stage: ControllerStage, { pinch, places, flights, redrawStill }: ShipHost) {
  const { control, tell, fallOn } = stage;
  const { targetsOf, nameOf } = places;
  const first = stage.inputs;
  let ship: ShipState = initialShip({
    x: first.size.width / 2,
    y: first.size.height * shipLayoutOf(first.desktop === true).parkAt,
    size: PARKED_SIZE,
    heading: 0,
  });
  let held: { x: number; y: number } | null = null;
  /** Whether the ship was loose when the hand last took it: a tap that moves nothing leaves it as it was found. */
  let looseWhenTaken = false;
  /** The screen was last told the ship is loose (`VoyageInputs.onShipLoose`). */
  let looseTold = false;
  /** The press of "Recentre" last answered. */
  let recentreSeen = first.recentreRun;
  /** A body took the ship from the finger holding it: until that finger lifts, its moves neither take nor drop the ship. */
  let takenFromTouch = false;
  /** On the ground the ship has left its region and stands at its own spot on screen (`groundHome`). */
  let parked = false;
  /** What the ship was last told to stand on, so the screen hears only a change. */
  let stands: Stands = NOWHERE;
  /** What is in the parked ship's way at the outer stop: the friends' bubbles. */
  let obstacles: readonly Disc[] = [];
  /** How far into the sky the ship is flown, and what it looks like and the camera does for it (`ship-depth.ts`): kept, refilled each frame. */
  const depthRoom = { homeY: 0, up: 0, down: 0 };
  const shipLook = flatLook();
  let dolly = 1;
  let flown = false;
  /** The station the ship is docking at, and the time (`seconds`) its room opens whatever the ship has done; null: none. */
  let docking: { readonly id: string; readonly opensAt: number } | null = null;
  /** The ship is held by the keys, not a finger, and the timer that lets it go. */
  let keyHeld = false;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;

  /** Tells the screen what the ship stands on, when that has changed. */
  const tellStands = (next: Stands) => {
    const same =
      next.id === stands.id &&
      (next.at === null || stands.at === null
        ? next.at === stands.at
        : Math.hypot(next.at.x - stands.at.x, next.at.y - stands.at.y) < STANDS_STEP);
    if (same) return;
    stands = next;
    stage.inputs.onStands?.(next);
  };

  /** Tells the screen the ship is loose, or not, when that has changed. Loose is `free`, which a hand and a fall also set, less both. */
  const tellLoose = () => {
    const loose = ship.free && ship.falling === null && held === null;
    if (loose === looseTold) return;
    looseTold = loose;
    stage.inputs.onShipLoose?.(loose);
  };

  /** Calls the ship home, wherever a hand or a fall had left it. */
  const callShipHome = () => {
    held = null;
    parked = false;
    ship = recentreShip(ship);
    tellLoose();
    redrawStill();
  };
  /** How near the ship must be let go to a place for it to go there, drawn in or at once. */
  const letGoReach = (target: ShipTarget) => {
    const pull = target.pull ?? PLACE_PULL;
    return Math.max(pull.capture, pull.fall);
  };
  /** The pull in a word, so the readout's line changes only when the pull does, not on every frame. */
  const pullWord = (strength: number) => (strength > 0.66 ? 'strongly' : strength > 0.33 ? 'firmly' : 'gently');

  /** Flies to the place the ship was let go over or drawn into; whatever it was docking at is over. */
  const go = (id: string, how: string) => {
    docking = null;
    places.goTo(id, how);
  };
  /** Opens the room of the station the ship docks at, wherever the ship is. */
  const openDock = (how: string) => {
    if (docking === null) return;
    const id = docking.id;
    ship = landShip(ship);
    go(id, how);
  };

  /** Letting go of the held ship: a tap calls it home, a drop near a place goes there, anywhere else it stays. */
  const letGoOfShip = (moved: boolean) => {
    letGo(moved);
    redrawStill();
  };
  const letGo = (moved: boolean) => {
    held = null;
    if (!moved) {
      if (stage.inputs.onShipTapped) {
        // The screen answers with the ship's sheet, and the ship stays: a ship that was parked is not left loose by the
        // hand that took it for a moment, and one that was loose is still.
        ship = { ...ship, free: looseWhenTaken, candidate: null, pullStrength: 0 };
        tell('ship tapped → its sheet');
        tellLoose();
        stage.inputs.onShipTapped();
        return;
      }
      parked = false;
      ship = recentreShip(ship);
      tell('ship tapped → home');
      return;
    }
    const candidate = ship.candidate;
    const targets = targetsOf(null);
    const reach = candidate === null ? undefined : targets.find((target) => target.id === candidate);
    const released = releaseShip(ship, targets, stage.inputs.reducedMotion);
    ship = released.state;
    if (released.goTo !== null) go(released.goTo, 'let go →');
    else if (ship.falling !== null) tell(`ship let go → drawn into ${nameOf(ship.falling)}`);
    else if (reach)
      tell(
        `ship let go ${Math.round(Math.hypot(reach.x - ship.x, reach.y - ship.y))} pt from ${nameOf(reach.id)} (needs < ${Math.round(letGoReach(reach))}) → stays`,
      );
    else tell('ship let go in empty sky → stays');
    tellLoose();
  };

  const stopKeys = () => {
    clearTimeout(keyTimer);
    keyTimer = undefined;
    keyHeld = false;
  };
  /** Moves the ship one key step, taking it if it is free to take, and lets it go once the keys rest. */
  const flyShipBy = (dx: number, dy: number): boolean => {
    const at = drawn(ship);
    // Not while a pinch has the view or the ship is hidden (a flight), not while a finger holds it, and not while a body
    // draws it in: a key held down repeats, and would take back a ship the body has just taken.
    if (pinch.pinching() || ship.falling !== null || !pickShip(ship, at.x, at.y)) return false;
    if (!keyHeld && held !== null) return false;
    const from = held ?? { x: ship.x, y: ship.y };
    const { width, height } = stage.inputs.size;
    held = {
      x: Math.min(width, Math.max(0, from.x + dx * SHIP_KEY_STEP)),
      y: Math.min(height, Math.max(0, from.y + dy * SHIP_KEY_STEP)),
    };
    // With reduced motion the ship is drawn where the key put it, so it may not be put past where it can go: the next key
    // would otherwise first spend its step coming back.
    if (stage.inputs.reducedMotion) {
      const room = shipBoundsOf(stage.inputs.size, stage.inputs.desktop === true);
      held = {
        x: Math.min(room.right, Math.max(room.left, held.x)),
        y: Math.min(room.bottom, Math.max(room.top, held.y)),
      };
    }
    if (!keyHeld) tell('ship flown by keys');
    keyHeld = true;
    redrawStill();
    clearTimeout(keyTimer);
    keyTimer = setTimeout(() => {
      keyTimer = undefined;
      if (!keyHeld) return;
      keyHeld = false;
      letGoOfShip(true);
    }, SHIP_KEY_LET_GO_MS);
    return true;
  };
  /**
   * The key that does what a tap on the ship does in your own Universe: open its sheet. Only where the screen has one (a
   * friend's Universe has none, and a tap there calls the ship home), and only while the ship is there to be tapped: not
   * hidden by a flight or a pinch, not held by a finger or by the keys, not falling into a place.
   */
  const openShipSheet = (): boolean => {
    const at = drawn(ship);
    if (stage.inputs.onShipTapped === undefined || pinch.pinching() || ship.falling !== null || held !== null)
      return false;
    if (!pickShip(ship, at.x, at.y)) return false;
    tell('ship key → its sheet');
    stage.inputs.onShipTapped();
    return true;
  };
  return {
    /**
     * Moves the ship with a frame and says what the screen is told of it. Returns the places it was drawn toward.
     * Each frame calls `frame`, `tellPull` and `drawn(targets)` in this order: the last two read what the first moved.
     */
    frame(frame: VoyageFrame): ShipTarget[] {
      const { width, height } = frame.size;
      const desktop = stage.inputs.desktop === true;
      const layout = shipLayoutOf(desktop);
      places.frame(frame);
      const targets = targetsOf(docking?.id ?? null);
      const bounds = shipBoundsOf(frame.size, desktop);
      // A pinch moves the camera under the ship, so it goes, as it does for a flight (the prototype's `zoomBusy`).
      // The ship stays out of the way of the moment's sentences, until its last has gone.
      const away =
        frame.flying ||
        pinch.pinching() ||
        (control.galaxyMoment !== null && control.galaxyMoment !== undefined) ||
        fallOn();
      // On the ground the ship is always landed: it stands over its region while that is on screen, else at its spot.
      const ground = stage.inputs.target.stop === 'ground';
      let home: ShipHome;
      if (ground) {
        const placed = groundHome({
          anchors: stage.anchors,
          regionId: standsOn(stage.inputs),
          spot: { x: width / 2, y: height * layout.parkAt },
          avoid: avoidOf(stage.anchors),
          bounds,
          parked,
        });
        home = placed.home;
        // While the view flies or is pinched the ship is hidden and the places move: it has parked nowhere, and when it is
        // back it stands on its region again.
        parked = !away && placed.parked;
      } else
        home = homeOf(
          frame,
          stage.anchors,
          standsOn(stage.inputs),
          stage.seconds,
          stage.inputs.reducedMotion,
          desktop,
          stage.inputs.target.stop === 'outer' ? obstacles : undefined,
        );
      ship = stepShip(
        ship,
        {
          home,
          drag: held,
          targets,
          away,
          bounds,
          reducedMotion: stage.inputs.reducedMotion,
          viewCentre: { x: width / 2, y: height * layout.leanCentre },
          leanLimit: Math.min(width, height) * LEAN_LIMIT,
          ground,
        },
        frame.dt,
      );
      // How far into the sky the ship is flown, from where it is on screen against where it parks: it is drawn smaller,
      // dimmer and shorter far off, and the camera moves with it. A flight (the camera is at its stop at once, as the ship
      // is hidden) and reduced motion (nothing moves) have none and cut the camera back. A pinch, the ground (the ship is
      // landed) and the outer stop (the ship pans the field) have none either, but the camera eases back, so it never pops
      // as a pinch begins.
      if (stage.inputs.reducedMotion || frame.flying) {
        depthLook(0, 0, shipLook);
        dolly = 1;
        flown = false;
      } else if (ground || away || stage.inputs.target.stop === 'outer') {
        depthLook(0, 0, shipLook);
        dolly = easeDolly(dolly, 0, frame.dt);
        flown = false;
      } else {
        depthRoom.homeY = home.y;
        depthRoom.up = home.y - bounds.top;
        depthRoom.down = bounds.bottom - home.y;
        const depth = depthOf(ship.y, depthRoom);
        depthLook(depth, ship.vy, shipLook);
        dolly = easeDolly(dolly, depth, frame.dt);
        flown = true;
      }
      control.dolly = dolly;
      flights.tellCaught(ship.falling === null ? null : nameOf(ship.falling));
      tellStands(
        ground
          ? standsOf({
              busy: held !== null || ship.falling !== null || ship.lift > 0 || away || ship.vis <= PRESENT_VIS,
              free: ship.free,
              parked,
              regionId: standsOn(stage.inputs),
              speed: Math.hypot(ship.vx, ship.vy),
              foot: footOf(ship),
              regionAt: frame.regionAt,
            })
          : NOWHERE,
      );
      const taken = takenFromFinger(ship, held !== null);
      if (taken !== null) {
        // A body took the ship from the hand: the hand lets go, and the rest of its touch neither moves nor drops it.
        if (keyHeld) stopKeys();
        else takenFromTouch = true;
        held = null;
        tell(`ship held → taken by ${nameOf(taken)}`);
      }
      const reached = away ? null : arrival(ship, targets, bounds);
      if (reached !== null) {
        ship = landShip(ship);
        go(reached, docking?.id === reached ? 'docked →' : 'drawn in →');
      } else if (docking !== null && (away || stage.seconds >= docking.opensAt)) {
        // The room is not kept waiting: a dock that has not arrived in time (or that a flight interrupted) opens it now.
        openDock('docking ran out →');
      }
      tellLoose();
      return targets;
    },
    /** While the ship is held, tells what pulls it. Returns whether it is held. */
    tellPull(): boolean {
      if (held === null) return false;
      tell(
        ship.candidate === null
          ? 'ship held · nothing near'
          : `ship held · pulled to ${nameOf(ship.candidate)} (${pullWord(ship.pullStrength)})`,
      );
      return true;
    },
    /** The ship as the frame that drew `targets` paints it. */
    drawn(targets: readonly ShipTarget[]): DrawnShip {
      const caught = ship.candidate === null ? undefined : targets.find((target) => target.id === ship.candidate);
      if (caught === undefined) return drawn(ship, null, ship.pullStrength, flown ? shipLook : null);
      // Lit in full where letting go now would go there (or the ship is already falling in), else as it pulls; held
      // inside a body's fall ring it fills toward full as the moment before the body takes it runs out.
      const goes =
        ship.falling !== null || Math.hypot(caught.x - ship.x, caught.y - ship.y) < (caught.pull ?? PLACE_PULL).capture;
      const lit = goes ? 1 : Math.max(ship.pullStrength, ship.dwell / HOLD_CAPTURE_SECONDS);
      return drawn(ship, { x: caught.x, y: caught.y }, lit, flown ? shipLook : null);
    },
    /** How far the ship leans the view. */
    lean: () => ship.lean,
    /** Whether a finger at `at` takes the ship. */
    picks: (at: Point) => pickShip(ship, at.x, at.y),
    /** A finger came down on the ship at `at`. */
    take(at: Point) {
      // A finger takes the ship from the keys: it is the finger's to let go now.
      stopKeys();
      takenFromTouch = false;
      looseWhenTaken = ship.free;
      held = at;
      tell('ship held');
      redrawStill();
    },
    /** The finger that took the ship moved to `at`. */
    follow(at: Point) {
      if (!takenFromTouch) {
        held = at;
        redrawStill();
      }
    },
    /** The finger that took the ship lifted; `moved` false is a tap. */
    fingerLifted(moved: boolean) {
      // The finger that a body took the ship from lifts: the ship is already on its way, and stays so.
      if (takenFromTouch) takenFromTouch = false;
      else letGoOfShip(moved);
    },
    /** A second finger (or the system) took the touch: the ship is no longer held, and goes home. */
    touchTaken() {
      if (takenFromTouch) {
        takenFromTouch = false;
        return;
      }
      callShipHome();
      tell('ship → home: a second finger came');
    },
    /** Turning the view while the ship falls into a place is asking for something else: it stays where it is. */
    viewTurned() {
      if (ship.falling !== null) {
        ship = { ...ship, falling: null, candidate: null, pullStrength: 0 };
        tell('ship drawn in → stopped: the view was turned');
      }
    },
    /** Two fingers take the view from the keys: the ship they held goes home, with no drop. */
    viewPinched() {
      if (keyHeld) {
        stopKeys();
        callShipHome();
      }
    },
    /** The screen shows another place: going somewhere calls the ship home, and it parks at the new stop. */
    placeChanged() {
      // A ship the keys held is let go of with no drop: the keys' pause must not send it anywhere from the new stop.
      if (keyHeld) {
        stopKeys();
        held = null;
      }
      parked = false;
      ship = recentreShip(ship);
      // Going somewhere else while the ship docks: the room is not opened over the new place.
      docking = null;
    },
    isDocking: () => docking !== null,
    openDock,
    tellLoose,
    /** The presses of "Recentre" so far: a new one calls the ship home, whatever has it. */
    recentre(run: number | undefined) {
      if (run !== recentreSeen) {
        recentreSeen = run;
        stopKeys();
        callShipHome();
        tell('ship → home: Recentre');
      }
    },
    setObstacles: (circles: readonly Disc[]) => {
      obstacles = circles;
    },
    flyShipBy,
    openShipSheet,
    /** See `VoyageController.dock`. */
    dock: (stationId: string) => {
      if (stage.inputs.onStation === undefined) return;
      const station = stage.anchors.find((anchor) => anchor.id === stationId && anchor.kind === 'station');
      const away = flights.flying() || pinch.pinching() || ship.vis <= PRESENT_VIS;
      const atOnce =
        stage.inputs.play !== true ||
        station === undefined ||
        stage.inputs.reducedMotion ||
        docking !== null ||
        held !== null;
      if (atOnce || away) {
        // A second press, or one on another station, while the ship docks: it is no longer falling there.
        if (docking !== null) ship = landShip(ship);
        docking = null;
        tell(`station pressed → opens ${nameOf(stationId)}`);
        stage.inputs.onStation(stationId);
        return;
      }
      // The ship falls to the station's side as it falls into a body let go near it (`ship-motion.ts`), and the room opens
      // when it arrives (`frame`).
      if (ship.falling !== null) ship = landShip(ship);
      docking = { id: stationId, opensAt: stage.seconds + DOCK_SECONDS };
      ship = { ...ship, free: true, falling: stationId, candidate: stationId };
      tell(`docking at ${nameOf(stationId)}`);
    },
    dispose() {
      // A stage that has gone holds nothing: no body takes, and no key's rest drops, a ship it held.
      if (keyHeld) held = null;
      stopKeys();
      docking = null;
      // The ship it left loose is not loose on the next stage: the screen takes the chip away with it.
      if (looseTold) {
        looseTold = false;
        stage.inputs.onShipLoose?.(false);
      }
    },
  };
}

export type StageShip = ReturnType<typeof createStageShip>;
