/**
 * What the trial's stage changes from frame to frame and touch to touch, outside React, and the pure rules it follows:
 * the driver's control (`VoyageControl`), the ship's motion (`ship-motion.ts`) and the stage's own gestures. It reaches
 * the main bundle, so it holds no three.js: the driver comes in on demand through `voyage-loader.ts`. Where a number
 * below copies the design prototype (`Universe.dc.html`, Round 7.3) it names the prototype's own constant.
 */
import { PanResponder, type GestureResponderEvent, type PanResponderInstance } from 'react-native';
import type { FlightLeg } from '../frame-rate/frame-meter';
import type { RigFocus } from '../space/camera-rig';
import type { loadSpaceRenderer } from '../space/load-space-renderer';
import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import { bareTapOf } from './bare-tap';
import { createFlightLegs } from './flight-legs';
import type { Disc, Point } from './outer/friend-field';
import type { OuterStop } from './outer/outer-stop';
import type { BirthHolder } from './birth/birth-holder';
import type { GlobeRoom } from './voyage-chains';
import { createPinchGesture, PINCH_STEP } from './pinch-gesture';
import { isNotch, pinchStops, turnForStop, wheelTurn as turnOfWheel } from './wheel-steps';
import { groundHome, NOWHERE, standsOf, type Stands } from './ground-home';
import { clusterToStepIn, groupsMoved } from './groups/group-screen';
import { createGroupPulls, type GroupShifts, type GroupTarget } from './groups/group-pull';
import { nameOfGroup, outwardOfGroup, superclusterOfGroup } from './groups/group-view';
import { climbOneStop, targetKey, type GalaxyAt, type GroupStop, type VoyageTarget } from './ladder';
import type { HeartOnScreen } from './voyage-control';
import { createPlayController, type PlayInputs } from './play/play-controller';
import { depthLook, depthOf, easeDolly, flatLook } from './ship-depth';
import { PLACE_PULL, pullOf } from './ship-gravity';
import { footOf } from './ship-ground';
import {
  arrival,
  drawn,
  HOLD_CAPTURE_SECONDS,
  initialShip,
  landShip,
  parkingSpot,
  pickShip,
  releaseShip,
  stepShip,
  takenFromFinger,
  type DrawnShip,
  type ShipBounds,
  type ShipHome,
  type ShipTarget,
  recentreShip,
  type ShipState,
} from './ship-motion';
import { createStageTouches, type Finger, type StageGesture } from './stage-touches';
import { stationSize } from './station-look';
import type {
  FallIn,
  GroupsOnScreen,
  UniverseOnScreen,
  VoyageControl,
  VoyageFrame,
  GalaxyFallRun,
  GalaxyMomentRun,
  VoyageGalaxies,
  VoyageGroups,
  VoyagePlanet,
} from './voyage-control';
import { loadVoyageRenderer } from './voyage-loader';

/** A drag has to move this far before it turns the view; a shorter press is a tap on whatever is under it. */
const DRAG_START = 8;
/**
 * Where the ship parks, where the view leans from and how far it may go, for each layout (the prototype's `DESK`
 * branches in its ship code). A phone keeps it clear of the header above and the chips below; a desktop has neither.
 */
export const SHIP_LAYOUT = {
  phone: { parkAt: 0.675, leanCentre: 0.56, margins: { side: 26, top: 150, bottom: 204 } },
  desktop: { parkAt: 0.8, leanCentre: 0.6, margins: { side: 26, top: 70, bottom: 60 } },
} as const;

/** The ship's layout: the desktop's when the screen is on the product's desktop layout. */
export const shipLayoutOf = (desktop: boolean) => (desktop ? SHIP_LAYOUT.desktop : SHIP_LAYOUT.phone);

/** The room the ship may go in on a stage of `size`: the layout's margins, the top never taking more than a quarter of its height and the bottom 30 per cent. */
export const shipBoundsOf = (size: Size, desktop: boolean): ShipBounds => {
  const { margins } = shipLayoutOf(desktop);
  return {
    left: margins.side,
    right: size.width - margins.side,
    top: Math.min(margins.top, size.height * 0.25),
    bottom: size.height - Math.min(margins.bottom, size.height * 0.3),
  };
};

/**
 * The wheel has rested this long (the prototype's 260 ms `settle` timer): what it turned short of a step eases back.
 * Under reduced motion, where the camera does not follow the wheel, a notch moves one stop and then waits this long.
 */
const WHEEL_REST_MS = 260;
/** A stop moved for the wheel or a pinch is given up as never taken by the screen after this long (seconds of frames). */
const MOVE_WAIT_SECONDS = 1.5;
/** Keys that only change another key: pressing one does not stop what the wheel or a pinch is still moving. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab']);
/** While the wheel turns, the camera follows it this far nearer or farther than its stop at most (the pinch's own range). */
const WHEEL_ZOOM = { least: 0.35, most: 3 } as const;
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
/**
 * A press this soon after a finger last took the ship, turned the land or pinched is the end of that gesture, not a tap on
 * bare ground: a browser sends a click when a pointer is lifted over the element it went down on, even after a drag.
 */
const AFTER_GESTURE_MS = 350;
/** The key that opens the map of the whole planet, at the ground. */
const MAP_KEY = 'm';
/** The key that opens "Your ship", as a tap on the ship does (your own Universe only). */
const SHIP_SHEET_KEY = 'y';
/**
 * Each press moves the ship this far, in points; a held key repeats. With reduced motion there is no spring to carry the
 * ship, so this is the whole move: two thirds of the ship's own length (`PARKED_SIZE`), enough to be seen in a still frame
 * and fine enough to aim, and a held key (some 30 repeats a second) still crosses a phone in a second or two.
 */
const SHIP_KEY_STEP = 22;
/** The ship flown by keys is let go this long after the last of them, as a lifted finger lets it go. */
const SHIP_KEY_LET_GO_MS = 700;
/**
 * Docking at a station (the prototype's: "go to one and your ship docks beside it"): a press on a station flies the ship
 * to its side, then the room opens. The dock is this far right of the station's picture and this share of its size up
 * (the prototype's `+ 34`, `- 22` beside a 40-point station), it counts as reached within {@link DOCK_ARRIVED} points,
 * and the room opens after {@link DOCK_SECONDS} whatever the ship has done, so a dock never keeps the room waiting.
 */
const DOCK_RIGHT = 12;
const DOCK_UP = 0.25;
const DOCK_ARRIVED = 6;
const DOCK_SECONDS = 1.1;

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
/** The ship goes round a globe whose radius on screen is over this (pixels): the same as the driver's `NAMED_FROM_PX`. */
const ORBIT_FROM_PX = 90;
/** The ship's size parked low in the sky, in points (the prototype's `hs = 32`). */
const PARKED_SIZE = 32;
/** The ship's size going round a globe, in points (the prototype's 26 for a planet in orbit). */
const ORBIT_SIZE = 26;
/** The ship's size standing on a region, in points. */
const REGION_SIZE = 30;
/**
 * Where the ship berths at a star, in radii of its sun on screen: up and to the right of it, about where the prototype's
 * `berth` (+30, −24 beside a sun some 40 pt across on a phone) puts it, tilted the same way. Its size follows the sun's,
 * within the prototype's 15 to 44 points.
 */
const BERTH = { right: 1.55, up: 1.2, size: 0.75, smallest: 15, largest: 44, heading: 0.56 } as const;
/** The corners round the sun the berth tries, in order: (right, up) as signs; mirrored to the left, the ship tilts left. */
const BERTH_CORNERS: readonly (readonly [number, number])[] = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
/** How far above a region's name point the ship stands, in points. */
const REGION_RISE = 22;
/** ... and under this: nearer than that the globe fills the view, and the ship parks instead. */
const ORBIT_TO_PX = 400;
/** The ship's orbit round a globe turns this fast, in radians per second (the prototype's `a = T * 0.5`). */
const ORBIT_RATE = 0.5;
/** The orbit's half width, as a share of the globe's radius (the prototype's `1.34`). */
const ORBIT_WIDTH = 1.34;
/** The orbit's half height, as a share of the globe's radius (the prototype's `0.34`). */
const ORBIT_HEIGHT = 0.34;
/** How far up the orbit's middle rides, as a share of the globe's radius (the prototype's `R * 0.1`). */
const ORBIT_RISE = 0.1;
/** A parked ship steps clear of a named place by at least this much, in points. */
const PARK_CLEARANCE = 24;
/** The view leans by at most this share of its short side (the prototype's `LM = min(W, H) * 0.3`). */
const LEAN_LIMIT = 0.3;
/** After a ship stops falling the screen keeps the name of where it was going this long, for the flight to start and take it over. */
const CAUGHT_KEPT_SECONDS = 0.8;
/** A parked ship hovers up and down by this much (points), at {@link BOB_RATE} (the prototype's `sin(1.3 T) * 2.5`). */
const BOB_HEIGHT = 2.5;
/** How fast a parked ship hovers (radians a second). */
const BOB_RATE = 1.3;

/**
 * At the outer stop the ship's lean moves the field this many times as far as it moves the universe's own view, so a
 * ship dragged across the sky carries a long way over the friends (eased in from 1, so entering never jumps).
 */
const OUTER_LEAN_GAIN = 3;
/** The gain eases in over about 0.3 s (a rate of 10 a second reaches 95 per cent then). */
const OUTER_GAIN_RATE = 10;
/** Leaving the outer stop, the field's lean fades into the ship's own at this rate a second, so the flight in never jumps. */
const OUTER_LEAN_FADE_RATE = 6;
/** A lean this near the ship's own, in points, has faded. */
const OUTER_LEAN_FADED = 0.5;
/** An arrow key turns the view, or at the outer stop moves the field, this far a press, in points. */
const KEY_PAN = 60;
/** The reported place of the universe is told on only when it moved this far (points) or its fade this much. */
const UNIVERSE_MOVED = 0.5;
const FADE_MOVED = 0.01;
const NO_PAN: Point = { x: 0, y: 0 };

/** The universe's reported place has changed enough to be worth drawing again. */
const moved = (told: UniverseOnScreen, next: UniverseOnScreen): boolean =>
  Math.hypot(next.x - told.x, next.y - told.y) >= UNIVERSE_MOVED ||
  Math.abs(next.radiusPx - told.radiusPx) >= UNIVERSE_MOVED ||
  Math.abs(next.fade - told.fade) >= FADE_MOVED ||
  (next.fade === 1) !== (told.fade === 1) ||
  Math.abs((next.web ?? 0) - (told.web ?? 0)) >= FADE_MOVED ||
  Math.abs((next.bodies ?? 1) - (told.bodies ?? 1)) >= FADE_MOVED ||
  ((next.web ?? 0) === 1) !== ((told.web ?? 0) === 1);
/** The ship is present enough to be named under (and so to be standing anywhere) above this share. */
const PRESENT_VIS = 0.9;
/** A pill that has moved less than this, in points, has not moved. */
const STANDS_STEP = 2;

/** A width and a height, in layout points. */
type Size = { readonly width: number; readonly height: number };

/** What the screen hands the controller on every render: where the person is, what they turned and what is drawn. */
export interface VoyageInputs {
  readonly session: UniverseMapSession;
  readonly view: UniverseView;
  readonly target: VoyageTarget;
  readonly size: Size;
  readonly turn: { readonly x: number; readonly y: number };
  readonly planet: VoyagePlanet | null;
  readonly siblings: readonly string[];
  readonly reducedMotion: boolean;
  /** The screen is on the product's desktop layout: the ship parks lower and may go nearer the edges. Default: a phone. */
  readonly desktop?: boolean;
  readonly universeFocus: Extract<RigFocus, { kind: 'universe' }>;
  /** See `VoyageControl.wholeReach`. */
  readonly wholeReach?: number;
  readonly systemFocus: (systemId: string) => Extract<RigFocus, { kind: 'system' }> | undefined;
  /** Opens a room: what a tap on its station does (once the ship has docked), and what letting the ship go over it does. */
  readonly onStation?: (id: string) => void;
  /** Play is offered (your own Universe in the new look): a sun, a planet and the dust take a finger (`play/`). */
  readonly play?: boolean;
  /** A star's planets, innermost first, for the play: the outer ones trail further. */
  readonly planetsOf?: (systemId: string) => readonly string[];
  /** Opens the map of the whole planet: what `M` does. Given only where a map can open (the ground of a planet with a formed region). */
  readonly onMap?: () => void;
  /** Told of each flight once it lands, when the frame-rate readout is on. */
  readonly onFlight?: (leg: FlightLeg) => void;
  /** Told when a flight starts and when it lands, so the screen can say where it is going. */
  readonly onFlying?: (flying: boolean) => void;
  /**
   * Told the name of the place a ship is being drawn into as it starts to fall (`ship-motion.ts`), so the flight line can say
   * where the ship is going before the flight starts, and null when the fall ends without a flight. A flight starting is
   * told by {@link VoyageInputs.onFlying}, and the screen puts the name away then.
   */
  readonly onCaught?: (name: string | null) => void;
  /**
   * Every frame: how hard the edges of the sky close in (`thrust`) and how strong the pale veil of landing or lifting off
   * is (`entry`), both 0 to 1 (`VoyageFrame`). Called from the frame loop: it must not set React state.
   */
  readonly onMotion?: (motion: { readonly thrust: number; readonly entry: number }) => void;
  /**
   * A cut where a flight would have been: a skipped flight (`'skip'`) or a change of place under reduced motion
   * (`'cut'`). The screen softens it with a dark veil that lifts.
   */
  readonly onCut?: (kind: 'skip' | 'cut') => void;
  /**
   * Told what the ship stands on whenever that changes, on the ground: the opened region under it, and where its pill
   * goes (`ground-home.ts`). Nothing at every other stop, and while the ship is held, flying or hidden.
   */
  readonly onStands?: (stands: Stands) => void;
  /**
   * Told what the fingers did, in one short line, whenever it changes ("pinch ×1.62 → in"), when the frame-rate readout
   * is on: one screenshot from a phone then shows which part of a gesture went wrong.
   */
  readonly onGesture?: (line: string) => void;
  /**
   * The outer stop of this screen (`outer/outer-stop.ts`), when it has one: at the universe stop a pinch out, a wheel
   * notch out or `-` goes past the rim instead of up, and at the outer stop the same three do nothing and a pinch in,
   * a wheel in, `+` or `=` come back. Absent (a friend's Universe, the trial off), every one is as it was.
   */
  readonly outer?: OuterStop | null;
  /**
   * Your own Universe has a web stop (3D, at least one star): the web is drawn between the universe stop and the outer stop
   * (`web/`), and the outer stop is measured from it. Absent or false, none of it.
   */
  readonly web?: boolean;
  /**
   * Holds a pan of the friends' field (a screen offset, in points) where the screen still shows enough friends; the
   * identity when absent. Read each time the field is moved.
   */
  readonly clampOuterPan?: (pan: Point) => Point;
  /** A fall into the stop to make (a friend's Universe after the crossing film): each id falls once. */
  readonly fallIn?: FallIn | null;
  /**
   * A tap on the ship (a touch that took it and let it go with the hand not moved). Given, the ship stays where it is
   * and the screen answers with its sheet; absent, a tap calls the ship home, as it did.
   */
  readonly onShipTapped?: () => void;
  /**
   * Told when the ship becomes loose (let go in empty sky: `ShipState.free`, not held, not falling) and when it stops
   * being, on change only. Called from the frame loop and from touches: it may set React state, never every frame.
   */
  readonly onShipLoose?: (loose: boolean) => void;
  /** Counts presses of "Recentre": the ship is called home each time this changes. */
  readonly recentreRun?: number;
  /** The stage's hold on new places for a birth in the sky (`birth/birth-holder.ts`); absent where none is told there. */
  readonly birth?: BirthHolder | null;
  /** The band a globe seen from orbit must keep within ({@link VoyageControl.globeRoom}). */
  readonly globeRoom?: GlobeRoom | null;
  /**
   * The account's superclusters and clusters (#871), and the group in view. Where given, a step out from a cluster goes to its
   * supercluster and from a supercluster to the web, and a step in from the web goes to the home supercluster, from a
   * supercluster to the cluster nearest the middle of the screen (or the pinch). Absent or null: every step is as it was.
   */
  readonly placeGroups?: VoyageGroups | null;
  /** The account's galaxies (#928), as the driver draws them; absent or null for none. */
  readonly galaxyWorlds?: VoyageGalaxies | null;
}

/** The nearest visible anchor of one of `kinds` to a point on screen. */
function nearestAnchor(anchors: readonly SpaceAnchor[], kinds: readonly SpaceAnchor['kind'][], x: number, y: number) {
  let best: SpaceAnchor | undefined;
  let bestDistance = Infinity;
  for (const anchor of anchors) {
    if (!anchor.visible || !kinds.includes(anchor.kind)) continue;
    const distance = Math.hypot(anchor.x - x, anchor.y - y);
    if (distance < bestDistance) {
      best = anchor;
      bestDistance = distance;
    }
  }
  return best;
}

/** Where one stop down goes from `view`, toward a point: the system or planet nearest it, the ground, or nowhere. */
export function descentOf(
  view: UniverseView,
  anchors: readonly SpaceAnchor[],
  x: number,
  y: number,
  galaxy: GalaxyAt | null = null,
): { readonly focus: string } | 'land' | null {
  if (view.kind === 'universe') {
    const system = nearestAnchor(anchors, ['system'], x, y);
    return system === undefined ? null : { focus: system.id };
  }
  if (view.kind === 'system') {
    // Down from a galaxy is the star (a topic) nearest the point; its black hole's inside is the fall's, not a step.
    if (galaxy?.galaxies.has(view.system.objectId) === true) {
      const star = galaxy.heart ? undefined : nearestAnchor(anchors, ['system'], x, y);
      return star === undefined ? null : { focus: star.id };
    }
    const planet = nearestAnchor(anchors, ['planet'], x, y);
    return planet === undefined ? null : { focus: planet.id };
  }
  // A topic of a galaxy goes down to the planet (a facet) nearest the point, and has no ground below that.
  if (galaxy?.galaxies.has(view.planet.parentId) === true) {
    const facet = view.selectedRegion === undefined ? nearestAnchor(anchors, ['planet'], x, y) : undefined;
    return facet === undefined ? null : { focus: facet.id };
  }
  return view.landed ? null : 'land';
}

/** Goes one stop down as {@link descentOf} says. Returns whether it moved. */
function goDown(session: UniverseMapSession, descent: ReturnType<typeof descentOf>): boolean {
  if (descent === null) return false;
  return descent === 'land' ? session.land() : session.focus(descent.focus);
}

/** One stop down, toward what is under a point: a system, a planet of the star, the ground of the planet. Returns whether it moved. */
export function descend(
  session: UniverseMapSession,
  view: UniverseView,
  anchors: readonly SpaceAnchor[],
  x: number,
  y: number,
  galaxy: GalaxyAt | null = null,
): boolean {
  return goDown(session, descentOf(view, anchors, x, y, galaxy));
}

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

/**
 * The region the ship stands on at the ground: the one chosen, else the first formed region, which the camera comes
 * down over (the prototype stands it on the region you landed on). Null above the ground.
 */
export function standsOn(inputs: Pick<VoyageInputs, 'target' | 'planet'>): string | null {
  if (inputs.target.stop !== 'ground') return null;
  return inputs.target.regionId ?? inputs.planet?.labels[0]?.objectId ?? null;
}

/** What a parked ship steps clear of: everything named on screen, with at least {@link PARK_CLEARANCE} round it. */
const avoidOf = (anchors: readonly SpaceAnchor[]) =>
  anchors
    .filter((anchor) => anchor.visible)
    .map((anchor) => ({ x: anchor.x, y: anchor.y, r: Math.max(PARK_CLEARANCE, anchor.radiusPx) }));

/**
 * Where the ship parks above the ground: standing on the region you landed on, round the globe, or low in the sky. (On
 * the ground it is always landed, and `groundHome` says where.)
 */
export function homeOf(
  frame: Pick<VoyageFrame, 'globe' | 'size' | 'sun'>,
  anchors: readonly SpaceAnchor[],
  regionId: string | null,
  seconds: number,
  reducedMotion = false,
  desktop = false,
  obstacles: readonly Disc[] = [],
): ShipHome {
  const { width, height } = frame.size;
  const globe = frame.globe;
  const region = anchors.find((anchor) => anchor.kind === 'region' && anchor.visible && anchor.id === regionId);
  if (region) return { x: region.x, y: region.y - REGION_RISE, size: REGION_SIZE, heading: 0 };
  // At a star the ship berths beside its sun, sized by it (the prototype's `berth`): up and to the right of it, or at the
  // first of the other three corners round it that no planet or station on screen is passing through. The home spring
  // glides it from one to the next, so a planet going by moves it aside, never under a finger.
  const sun = frame.sun;
  if (sun !== undefined && sun !== null && sun.radiusPx > 0) {
    const avoid = avoidOf(anchors);
    const size = Math.min(BERTH.largest, Math.max(BERTH.smallest, sun.radiusPx * BERTH.size));
    for (const [side, rise] of BERTH_CORNERS) {
      const x = sun.x + sun.radiusPx * BERTH.right * side;
      const y = sun.y - sun.radiusPx * BERTH.up * rise;
      if (avoid.every((disc) => Math.hypot(disc.x - x, disc.y - y) >= disc.r + size / 2))
        return { x, y, size, heading: BERTH.heading * side };
    }
  }
  if (globe !== null && globe.radiusPx > ORBIT_FROM_PX && globe.radiusPx < ORBIT_TO_PX) {
    const angle = seconds * ORBIT_RATE;
    return {
      x: globe.x + Math.cos(angle) * globe.radiusPx * ORBIT_WIDTH,
      y: globe.y + Math.sin(angle) * globe.radiusPx * ORBIT_HEIGHT - globe.radiusPx * ORBIT_RISE,
      size: ORBIT_SIZE,
      heading: Math.atan2(Math.cos(angle) * ORBIT_HEIGHT, -Math.sin(angle)) + Math.PI / 2,
    };
  }
  const avoid = avoidOf(anchors).concat(obstacles);
  // Low in the sky the ship hovers gently, as the prototype's does; with reduced motion it holds still.
  const bob = reducedMotion ? 0 : Math.sin(seconds * BOB_RATE) * BOB_HEIGHT;
  const spot = parkingSpot({ anchor: { x: width / 2, y: height * shipLayoutOf(desktop).parkAt }, avoid });
  return { ...spot, y: spot.y + bob, size: PARKED_SIZE, heading: 0 };
}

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
  let inputs = first;
  let anchors: readonly SpaceAnchor[] = [];
  let origin = { x: 0, y: 0 };
  let ship: ShipState = initialShip({
    x: first.size.width / 2,
    y: first.size.height * shipLayoutOf(first.desktop === true).parkAt,
    size: PARKED_SIZE,
    heading: 0,
  });
  let held: { x: number; y: number } | null = null;
  /** Whether the ship was loose when the hand last took it: a tap that moves nothing leaves it as it was found. */
  let looseWhenTaken = false;
  /** The screen was last told the ship is loose ({@link VoyageInputs.onShipLoose}). */
  let looseTold = false;
  /** The press of "Recentre" last answered. */
  let recentreSeen = first.recentreRun;
  /** A body took the ship from the finger holding it: until that finger lifts, its moves neither take nor drop the ship. */
  let takenFromTouch = false;
  let seconds = 0;
  /** On the ground the ship has left its region and stands at its own spot on screen (`groundHome`). */
  let parked = false;
  /** What the ship was last told to stand on, so the screen hears only a change. */
  let stands: Stands = NOWHERE;
  const legs = createFlightLegs(first.target);
  /** The screen was last told a flight is under way ({@link VoyageInputs.onFlying}). */
  let flying = false;
  /** The friends' field: how far it has been moved (a screen offset, points), what the ship's lean multiplies by, what is in its way. */
  let fieldPan: Point = { x: 0, y: 0 };
  let leanGain = 1;
  let obstacles: readonly Disc[] = [];
  /** The view's lean at the outer stop, kept while it fades into the ship's own after leaving it; null at rest. */
  let carriedLean: Point | null = null;
  /** The universe's place as last told to {@link VoyageController.subscribe}, and who is listening. */
  let universeTold: UniverseOnScreen | null = null;
  /** The groups' centres as last told. */
  let groupsTold: GroupsOnScreen | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  /** See {@link VoyageController.stillRedraws}. */
  let stillRedraws = 0;
  /** With reduced motion, asks for the still frame to be drawn again, after the ship was moved where no frame sees it. */
  const redrawStill = () => {
    if (!inputs.reducedMotion) return;
    stillRedraws += 1;
    notify();
  };
  /** Your galaxies and whether the person is at a black hole: what the ladder reads of them; null for a universe with none. */
  const galaxyAt = (): GalaxyAt | null => {
    const galaxies = inputs.placeGroups?.index.galaxies;
    return galaxies === undefined || galaxies.size === 0
      ? null
      : { galaxies, heart: inputs.outer?.getState().heart === true };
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
  const atOuterStop = () => inputs.view.kind === 'universe' && inputs.outer?.getState().on === true;
  /** At the web stop: like the outer stop, a turn made here is not stored, but there is no field to move either. */
  const atWebStop = () => inputs.view.kind === 'universe' && inputs.outer?.getState().web === true;
  /** At the outer stop or the web stop: above the universe stop, where a pinch in or a notch in comes down, never to a star. */
  const atBeyond = () => {
    const state = inputs.outer?.getState();
    return inputs.view.kind === 'universe' && state !== undefined && (state.on || state.web);
  };
  const clampField = (pan: Point): Point => inputs.clampOuterPan?.(pan) ?? pan;
  /** The last frame was in a fall into the stop. */
  let fell = false;
  /** How far into the sky the ship is flown, and what it looks like and the camera does for it (`ship-depth.ts`): kept, refilled each frame. */
  const depthRoom = { homeY: 0, up: 0, down: 0 };
  const shipLook = flatLook();
  let dolly = 1;
  let flown = false;
  /** The name the screen was last told a ship is being drawn into ({@link VoyageInputs.onCaught}), and when. */
  let caughtTold: string | null = null;
  let caughtAt = 0;
  /**
   * Tells the screen where the ship is being drawn in: at once when it starts, and the end of the fall only a moment after
   * it, which is the flight starting (the screen puts the name away then) or the fall having come to nothing.
   */
  const tellCaught = (name: string | null) => {
    if (name === null) {
      if (caughtTold === null || seconds - caughtAt < CAUGHT_KEPT_SECONDS) return;
    } else if (name === caughtTold) {
      caughtAt = seconds;
      return;
    } else caughtAt = seconds;
    caughtTold = name;
    inputs.onCaught?.(name);
  };
  /** The groups the ship could be let go over, as the last frame drew them (`groups/group-pull.ts`). */
  const groupPulls = createGroupPulls();
  let groupTargets: readonly GroupTarget[] = [];
  /** Where the groups' buttons stand against their centres, told by the stage (`setGroupShifts`). */
  let groupShifts: GroupShifts = new Map();
  /** The station the ship is docking at, and the time (`seconds`) its room opens whatever the ship has done; null: none. */
  let docking: { readonly id: string; readonly opensAt: number } | null = null;
  /** The ship's targets, with the station it docks at moved to its side. */
  const targetsOf = (all: readonly SpaceAnchor[]): ShipTarget[] => {
    const targets = shipTargets(all, groupTargets);
    if (docking === null) return targets;
    const station = all.find((anchor) => anchor.id === docking!.id && anchor.kind === 'station');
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
  /** Which opened region's land is under a point of the screen, and where the globe is, as the last frame drew them. */
  let regionAtLast: VoyageFrame['regionAt'];
  let globeLast: VoyageFrame['globe'] = null;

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
      regionAtLast = frame.regionAt;
      globeLast = frame.globe;
      seconds += frame.dt;
      pinch.frame(frame.dt, frame.flying);
      flyingNow = frame.flying;
      // A stop the screen never took (a step that changed nothing it shows) does not hold what is left forever.
      if (movedFrom !== null && seconds - movedAt > MOVE_WAIT_SECONDS) stopMoving();
      if (Math.abs(wheelTurn) >= turnForStop(wheelMoved)) turnWheel();
      moveNotches();
      moveLeft();
      playing.frame(frame.dt, frame.flying, frame.sun ?? null);
      const { width, height } = frame.size;
      const desktop = inputs.desktop === true;
      const layout = shipLayoutOf(desktop);
      groupTargets = groupPulls.update(frame.groups ?? null, inputs.target.stop, frame.size, groupShifts);
      const targets = targetsOf(anchors);
      const bounds = shipBoundsOf(frame.size, desktop);
      // A pinch moves the camera under the ship, so it goes, as it does for a flight (the prototype's `zoomBusy`).
      // The ship stays out of the way of the moment's sentences, until its last has gone.
      const away =
        frame.flying ||
        pinch.pinching() ||
        (control.galaxyMoment !== null && control.galaxyMoment !== undefined) ||
        fallOn();
      // On the ground the ship is always landed: it stands over its region while that is on screen, else at its spot.
      const ground = inputs.target.stop === 'ground';
      let home: ShipHome;
      if (ground) {
        const placed = groundHome({
          anchors,
          regionId: standsOn(inputs),
          spot: { x: width / 2, y: height * layout.parkAt },
          avoid: avoidOf(anchors),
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
          anchors,
          standsOn(inputs),
          seconds,
          inputs.reducedMotion,
          desktop,
          inputs.target.stop === 'outer' ? obstacles : undefined,
        );
      ship = stepShip(
        ship,
        {
          home,
          drag: held,
          targets,
          away,
          bounds,
          reducedMotion: inputs.reducedMotion,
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
      if (inputs.reducedMotion || frame.flying) {
        depthLook(0, 0, shipLook);
        dolly = 1;
        flown = false;
      } else if (ground || away || inputs.target.stop === 'outer') {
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
      tellCaught(ship.falling === null ? null : nameOf(ship.falling));
      tellStands(
        ground
          ? standsOf({
              busy: held !== null || ship.falling !== null || ship.lift > 0 || away || ship.vis <= PRESENT_VIS,
              free: ship.free,
              parked,
              regionId: standsOn(inputs),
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
      } else if (docking !== null && (away || seconds >= docking.opensAt)) {
        // The room is not kept waiting: a dock that has not arrived in time (or that a flight interrupted) opens it now.
        const id = docking.id;
        ship = landShip(ship);
        go(id, 'docking ran out →');
      }
      tellLoose();
      control.lean = leanOf(ship.lean, frame.dt);
      inputs.onMotion?.({ thrust: frame.thrust ?? 0, entry: frame.entry ?? 0 });
      tellUniverse(frame.universe ?? null);
      tellGroups(frame.groups ?? null);
      tellHeart(frame.heart ?? null);
      // A fall into the stop (a friend's Universe after the crossing film) is timed as a flight of its own, and the
      // screen says nothing of it: the film has just said where you are going.
      const falling = frame.falling === true;
      if (falling && !fell) legs.asked(control.target, performance.now(), 'fall');
      fell = falling;
      const said = frame.flying && !falling;
      if (said !== flying) {
        flying = said;
        // A flight takes the line over from the fall: a second fall into the same place must be told again.
        if (flying) caughtTold = null;
        inputs.onFlying?.(flying);
      }
      const landed = legs.frame(frame.flying, frame.programs, performance.now());
      if (landed !== null) inputs.onFlight?.(landed);
      if (held !== null)
        tell(
          ship.candidate === null
            ? 'ship held · nothing near'
            : `ship held · pulled to ${nameOf(ship.candidate)} (${pullWord(ship.pullStrength)})`,
        );
      else if (pinch.pinching() && frame.flying) tell('pinch · hurrying the flight to its stop');
      const caught = ship.candidate === null ? undefined : targets.find((target) => target.id === ship.candidate);
      if (caught === undefined) return drawn(ship, null, ship.pullStrength, flown ? shipLook : null);
      // Lit in full where letting go now would go there (or the ship is already falling in), else as it pulls; held
      // inside a body's fall ring it fills toward full as the moment before the body takes it runs out.
      const goes =
        ship.falling !== null || Math.hypot(caught.x - ship.x, caught.y - ship.y) < (caught.pull ?? PLACE_PULL).capture;
      const lit = goes ? 1 : Math.max(ship.pullStrength, ship.dwell / HOLD_CAPTURE_SECONDS);
      return drawn(ship, { x: caught.x, y: caught.y }, lit, flown ? shipLook : null);
    },
  };
  /** A fall into a black hole runs (`setGalaxyFall`): the layer over the sky has the touch, and the keys are its own. */
  const fallOn = (): boolean => control.galaxyFall?.live() === true;
  const pinch = createPinchGesture(control);
  const touches = createStageTouches();
  /** What the play reads, made again only when the screen's inputs change (it is read every frame). */
  let playRead: { readonly from: VoyageInputs; readonly inputs: PlayInputs } | null = null;
  const noPlanets = () => [];
  const playing = createPlayController(
    control,
    () => {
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
    () => anchors,
    () => redrawStill(),
    (line) => tell(line),
  );
  /** Where the finger the stage took came down, and how long it rested there before moving: what the play asks about. */
  let downAt: Point | null = null;
  let restedMs = 0;

  /** Tells the screen what the ship stands on, when that has changed. */
  const tellStands = (next: Stands) => {
    const same =
      next.id === stands.id &&
      (next.at === null || stands.at === null
        ? next.at === stands.at
        : Math.hypot(next.at.x - stands.at.x, next.at.y - stands.at.y) < STANDS_STEP);
    if (same) return;
    stands = next;
    inputs.onStands?.(next);
  };

  /** Tells the screen the ship is loose, or not, when that has changed. Loose is `free`, which a hand and a fall also set, less both. */
  const tellLoose = () => {
    const loose = ship.free && ship.falling === null && held === null;
    if (loose === looseTold) return;
    looseTold = loose;
    inputs.onShipLoose?.(loose);
  };

  /** Calls the ship home, wherever a hand or a fall had left it. */
  const callShipHome = () => {
    held = null;
    parked = false;
    ship = recentreShip(ship);
    tellLoose();
    redrawStill();
  };

  /** The line last told through `onGesture`. */
  let gestureLine = '';
  const tell = (line: string) => {
    if (line === gestureLine) return;
    gestureLine = line;
    inputs.onGesture?.(line);
  };
  const nameOf = (id: string | null): string => {
    if (id === null) return 'nothing';
    const index = inputs.placeGroups?.index;
    return (
      anchors.find((anchor) => anchor.id === id)?.name ??
      (groupPulls.levelOf(id) === undefined || index === undefined ? undefined : nameOfGroup(index, id)) ??
      'nothing'
    );
  };
  const times = (ratio: number) => `×${ratio.toFixed(2)}`;
  /** How near the ship must be let go to a place for it to go there, drawn in or at once. */
  const letGoReach = (target: ShipTarget) => {
    const pull = target.pull ?? PLACE_PULL;
    return Math.max(pull.capture, pull.fall);
  };
  /** The pull in a word, so the readout's line changes only when the pull does, not on every frame. */
  const pullWord = (strength: number) => (strength > 0.66 ? 'strongly' : strength > 0.33 ? 'firmly' : 'gently');

  /** Flies to the place the ship was let go over or drawn into: a station opens its room, as a tap does. */
  const go = (id: string, how: string) => {
    docking = null;
    const level = groupPulls.levelOf(id);
    if (level !== undefined && inputs.outer) {
      // A supercluster or a cluster: the same flight its named button asks for.
      tell(`ship ${how} ${nameOf(id)}`);
      inputs.outer.enterGroup({ level, id });
      return;
    }
    if (anchors.some((anchor) => anchor.id === id && anchor.kind === 'station')) {
      tell(`ship ${how} opens ${nameOf(id)}`);
      inputs.onStation?.(id);
    } else {
      tell(`ship ${how} ${nameOf(id)}`);
      void inputs.session.focus(id);
    }
  };

  /**
   * The view's lean. At the outer stop the field is moved by moving the camera's aim, so the 3D universe and the layer
   * move together: the lean is the field's offset, taken the other way (a view that leans right shows everything
   * sliding left, `placeCamera`), less the ship's own lean times the gain, all held where the screen still shows
   * friends. Leaving, it fades into the ship's lean, so the flight in starts without a jump.
   */
  const leanOf = (shipLean: Point, dt: number): Point => {
    if (inputs.target.stop === 'outer') {
      const ease = inputs.reducedMotion ? 1 : 1 - Math.exp(-dt * OUTER_GAIN_RATE);
      leanGain += (OUTER_LEAN_GAIN - leanGain) * ease;
      carriedLean = outerLean(shipLean);
      return carriedLean;
    }
    leanGain = 1;
    if (carriedLean === null) return shipLean;
    const fade = inputs.reducedMotion ? 1 : 1 - Math.exp(-dt * OUTER_LEAN_FADE_RATE);
    const next = {
      x: carriedLean.x + (shipLean.x - carriedLean.x) * fade,
      y: carriedLean.y + (shipLean.y - carriedLean.y) * fade,
    };
    carriedLean = Math.hypot(next.x - shipLean.x, next.y - shipLean.y) < OUTER_LEAN_FADED ? null : next;
    return carriedLean ?? shipLean;
  };
  const outerLean = (shipLean: Point): Point => {
    const field = clampField({ x: fieldPan.x - shipLean.x * leanGain, y: fieldPan.y - shipLean.y * leanGain });
    return { x: -field.x, y: -field.y };
  };
  /** Moves the field to `pan` (held where the screen still shows friends), and tells whoever draws it, with no frame between. */
  const moveField = (pan: Point) => {
    fieldPan = clampField(pan);
    control.lean = outerLean(ship.lean);
    carriedLean = control.lean;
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

  /** The group the camera is at now (a supercluster or cluster stop), from the target; null at every other stop. */
  const groupAtStop = (): GroupStop | null => {
    const { stop, groupId } = inputs.target;
    return (stop === 'supercluster' || stop === 'cluster') && groupId ? { level: stop, id: groupId } : null;
  };

  /**
   * One stop out: at the whole universe, a cluster goes to its supercluster and a supercluster to the web (#871); with no
   * groups, to the web where this screen has one and else past the rim; from the web past the rim; up the ladder anywhere
   * else. Returns whether it moved.
   */
  const stepOut = (): boolean => {
    const outer = inputs.outer;
    // The heart of a galaxy is a stop of it: one step out is the galaxy.
    if (outer?.getState().heart === true) {
      outer.leaveHeart();
      tell('out of the heart');
      return true;
    }
    if (!outer || inputs.view.kind !== 'universe')
      return climbOneStop(inputs.session, inputs.view, galaxyAt()?.galaxies ?? null);
    const at = outer.getState();
    if (at.on) {
      tell('beyond your universe · nothing is farther out');
      return false;
    }
    fieldPan = NO_PAN;
    const groups = inputs.placeGroups ?? null;
    const here = groupAtStop();
    const above = groups === null || here === null ? null : outwardOfGroup(groups.index, here);
    if (groups !== null && above !== null) {
      outer.enterGroup(above);
      tell(`out to ${nameOfGroup(groups.index, above.id) ?? 'its supercluster'}`);
      return true;
    }
    if (at.webAllowed && !at.web) {
      outer.enterWeb();
      tell('out to your whole universe');
      return true;
    }
    outer.enter();
    tell('out past your universe');
    return true;
  };
  /**
   * One stop in: from the outer stop to the web (or, with none, your first stars), from the web to your first stars, never
   * to a star; anywhere else toward what is under a point. With groups (#871) the web goes in to the home supercluster
   * (never to a kept cluster), a supercluster to the cluster nearest `at` (the middle of the screen, or the pinch), and a
   * cluster to the star nearest it as the whole universe did. Returns whether it moved.
   */
  const stepIn = (towards: () => boolean, at: Point): boolean => {
    const groups = inputs.placeGroups ?? null;
    if (!atBeyond()) {
      const cluster = clusterToStepIn(inputs.target.stop, groupsTold, at.x, at.y);
      if (groups !== null && cluster !== undefined) {
        inputs.outer?.enterGroup(cluster);
        tell(`in to ${nameOfGroup(groups.index, cluster.id) ?? 'a cluster'}`);
        return true;
      }
      return towards();
    }
    const outer = inputs.outer!;
    const state = outer.getState();
    if (state.web && groups !== null) {
      const home = superclusterOfGroup(groups.index, groups.inView);
      outer.enterGroup(home);
      tell(`in to ${nameOfGroup(groups.index, home.id) ?? 'your supercluster'}`);
      return true;
    }
    const toWeb = state.on && state.webAllowed;
    outer.down();
    tell(toWeb ? 'back to your whole universe' : 'back to your first stars');
    return true;
  };

  let startTurn = { x: 0, y: 0 };
  let startPan: Point = { x: 0, y: 0 };
  /**
   * Where a pinch in would go: what was under the fingers when they came down. It is chosen then, because the camera
   * zooms toward it as they spread and everything else moves on screen.
   */
  let pinchDescent: ReturnType<typeof descentOf> = null;
  /** Where the fingers of the pinch in progress came down, for a step in from a supercluster (the cluster nearest them). */
  let pinchAt: Point = { x: 0, y: 0 };
  const centre = () => ({ x: inputs.size.width / 2, y: inputs.size.height / 2 });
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

  /** Letting go of the held ship: a tap calls it home, a drop near a place goes there, anywhere else it stays. */
  const letGoOfShip = (moved: boolean) => {
    letGo(moved);
    redrawStill();
  };
  const letGo = (moved: boolean) => {
    held = null;
    if (!moved) {
      if (inputs.onShipTapped) {
        // The screen answers with the ship's sheet, and the ship stays: a ship that was parked is not left loose by the
        // hand that took it for a moment, and one that was loose is still.
        ship = { ...ship, free: looseWhenTaken, candidate: null, pullStrength: 0 };
        tell('ship tapped → its sheet');
        tellLoose();
        inputs.onShipTapped();
        return;
      }
      parked = false;
      ship = recentreShip(ship);
      tell('ship tapped → home');
      return;
    }
    const candidate = ship.candidate;
    const targets = shipTargets(anchors, groupTargets);
    const reach = candidate === null ? undefined : targets.find((target) => target.id === candidate);
    const released = releaseShip(ship, targets, inputs.reducedMotion);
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
        // A finger takes the ship from the keys: it is the finger's to let go now.
        stopKeys();
        takenFromTouch = false;
        looseWhenTaken = ship.free;
        held = gesture.at;
        tell('ship held');
        redrawStill();
        return;
      case 'ship-move':
        if (!takenFromTouch) {
          held = gesture.at;
          redrawStill();
        }
        return;
      case 'ship-let-go':
        // The finger that a body took the ship from lifts: the ship is already on its way, and stays so.
        if (takenFromTouch) takenFromTouch = false;
        else letGoOfShip(gesture.moved);
        return;
      case 'ship-home':
        // A second finger (or the system) took the touch: the ship is no longer held, and goes home.
        if (takenFromTouch) {
          takenFromTouch = false;
          return;
        }
        callShipHome();
        tell('ship → home: a second finger came');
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
        startTurn = { x: inputs.turn.x, y: inputs.turn.y };
        startPan = fieldPan;
        // Turning the view while the ship falls into a place is asking for something else: it stays where it is.
        if (ship.falling !== null) {
          ship = { ...ship, falling: null, candidate: null, pullStrength: 0 };
          tell('ship drawn in → stopped: the view was turned');
        }
        return;
      case 'turn':
        // Past the rim a drag moves the field with the finger, and nothing is stored. At the web there is no field: a turn
        // made out there would still be there at your first stars, so it is not made.
        if (atOuterStop()) {
          moveField({ x: startPan.x + gesture.dx, y: startPan.y + gesture.dy });
          return;
        }
        if (atWebStop()) return;
        inputs.session.camera({ x: startTurn.x - gesture.dx, y: startTurn.y - gesture.dy, scale: 1 });
        return;
      case 'pinch-begin':
        // Two fingers take the view from the keys: the ship they held goes home, with no drop.
        if (keyHeld) {
          stopKeys();
          callShipHome();
        }
        // A pinch a finger landed again on carries on toward the place it was going to.
        if (!gesture.resumes) {
          pinchDescent = descentOf(inputs.view, anchors, gesture.between.x, gesture.between.y, galaxyAt());
          pinchAt = { x: gesture.between.x, y: gesture.between.y };
        }
        // At a supercluster a pinch in goes toward the cluster under the fingers; elsewhere toward a star or planet.
        pinch.begin(
          gesture.spread,
          clusterToStepIn(inputs.target.stop, groupsTold, pinchAt.x, pinchAt.y)?.id ??
            (pinchDescent !== null && pinchDescent !== 'land' ? pinchDescent.focus : null),
        );
        tell(`pinch ${times(pinch.ratio())}`);
        return;
      case 'pinch-move':
        // The camera follows the fingers (the prototype's `zoomTo`); with reduced motion it only moves on release.
        pinch.move(gesture.spread, !inputs.reducedMotion);
        tell(`pinch ${times(pinch.ratio())}`);
        return;
      case 'pinch-pause':
        tell(`pinch ${times(pinch.ratio())} · a finger lifted`);
        return;
      case 'pinch-end': {
        const ratio = pinch.ratio();
        // A long pinch crosses a stop for each whole step it spread or closed: the first now, the rest one by one once the
        // screen has taken each (`moveLeft`). Under reduced motion it moves one, as a key does.
        const stops = inputs.reducedMotion ? 1 : Math.max(1, pinchStops(ratio));
        const from = targetKey(inputs.target);
        const outcome = pinch.end((direction) => {
          const moved = direction === 'in' ? stepIn(() => goDown(inputs.session, pinchDescent), pinchAt) : stepOut();
          if (moved) {
            movedFrom = from;
            stopsLeft = stops > 1 ? { direction, count: stops - 1, at: pinchAt } : null;
          }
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
  /** The moment a star becomes a galaxy is playing and has not reached the galaxy (`setGalaxyMoment`): the stage takes no touch or key of its own meanwhile. */
  const momentOn = (): boolean => control.galaxyMoment?.live() === true;

  const feed = (fingers: readonly Finger[]) => {
    const gestures = touches.update(
      fingers,
      (at) => pickShip(ship, at.x, at.y),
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
      const at = local(event);
      return pickShip(ship, at.x, at.y);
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
    const from = targetKey(inputs.target);
    const moved =
      direction === 'in'
        ? stepIn(() => descend(inputs.session, inputs.view, anchors, at.x, at.y, galaxyAt()), at)
        : stepOut();
    movedFrom = moved ? from : null;
    movedAt = seconds;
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
    const cluster = clusterToStepIn(inputs.target.stop, groupsTold, at.x, at.y);
    if (cluster !== undefined) return cluster.id;
    const descent = descentOf(inputs.view, anchors, at.x, at.y, galaxyAt());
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
  /** The ship is held by the keys, not a finger, and the timer that lets it go. */
  let keyHeld = false;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;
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
    const { width, height } = inputs.size;
    held = {
      x: Math.min(width, Math.max(0, from.x + dx * SHIP_KEY_STEP)),
      y: Math.min(height, Math.max(0, from.y + dy * SHIP_KEY_STEP)),
    };
    // With reduced motion the ship is drawn where the key put it, so it may not be put past where it can go: the next key
    // would otherwise first spend its step coming back.
    if (inputs.reducedMotion) {
      const room = shipBoundsOf(inputs.size, inputs.desktop === true);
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
    if (inputs.onShipTapped === undefined || pinch.pinching() || ship.falling !== null || held !== null) return false;
    if (!pickShip(ship, at.x, at.y)) return false;
    tell('ship key → its sheet');
    inputs.onShipTapped();
    return true;
  };
  return {
    load: loadVoyageRenderer(control),
    responder,
    sync(next) {
      if (targetKey(next.target) !== targetKey(inputs.target)) {
        // Going somewhere calls the ship home: it parks at the new stop. A pinch's zoom has done its work: the flight
        // leaves from where it left the camera. A ship the keys held is let go of with no drop: the keys' pause must
        // not send it anywhere from the new stop.
        if (keyHeld) {
          stopKeys();
          held = null;
        }
        parked = false;
        ship = recentreShip(ship);
        pinch.targetChanged();
        playing.placeChanged();
        // Going somewhere else while the ship docks: the room is not opened over the new place.
        docking = null;
        // The stop the wheel or a pinch moved has arrived, and the next may follow; a place reached any other way (Back,
        // the rail, a name) ends what they were still to move.
        if (movedFrom !== null) movedFrom = null;
        else stopMoving();
        // The field starts from where it was drawn at rest each time the stop is entered.
        if (next.target.stop === 'outer') fieldPan = NO_PAN;
        legs.asked(next.target, performance.now());
        if (next.reducedMotion) next.onCut?.('cut');
      }
      // Reduced motion turned on: no frame will settle a spring or bring the docking ship in.
      if (next.reducedMotion && !inputs.reducedMotion) {
        playing.placeChanged();
        if (docking !== null) {
          const id = docking.id;
          ship = landShip(ship);
          inputs = next;
          go(id, 'reduced motion → opens');
        }
      }
      inputs = next;
      tellLoose();
      if (next.recentreRun !== recentreSeen) {
        // "Recentre" was pressed: whatever has the ship, it goes home.
        recentreSeen = next.recentreRun;
        stopKeys();
        callShipHome();
        tell('ship → home: Recentre');
      }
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
      anchors = next;
    },
    setGroupShifts(next) {
      groupShifts = next;
    },
    setOrigin(x, y) {
      origin = { x, y };
    },
    wheel(deltaY, deltaMode = 0, ctrlKey = false) {
      // A fall into a black hole or the moment a star becomes a galaxy is on: a notch or a trackpad's pinch is no stop's to take
      // (one would leave the heart and drop the fall), and nothing the wheel was following is left to move.
      if (momentOn() || fallOn()) return;
      // Under reduced motion the camera follows nothing: a notch moves one stop, and the wheel then rests.
      if (inputs.reducedMotion) {
        if (wheelResting || deltaY === 0) return;
        wheelResting = true;
        wheelTimer = setTimeout(() => (wheelResting = false), WHEEL_REST_MS);
        const at = centre();
        if (deltaY < 0) stepIn(() => descend(inputs.session, inputs.view, anchors, at.x, at.y, galaxyAt()), at);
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
    key(name) {
      // The moment a star becomes a galaxy is on: the keys are not the stage's (Escape is Back's, which skips it).
      if (momentOn()) return false;
      // A fall into a black hole runs: the arrows look round inside it, and no other key is the stage's meanwhile.
      if (fallOn()) return control.galaxyFall?.key(name) === true;
      if (!MODIFIER_KEYS.has(name)) stopMoving();
      const { session, view } = inputs;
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
          ? moveField({ x: fieldPan.x - dx, y: fieldPan.y - dy })
          : atWebStop()
            ? undefined
            : turnBy(dx, dy);
      const down = () => stepIn(() => descend(session, view, anchors, at.x, at.y, galaxyAt()), at);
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
      if (name.toLowerCase() === MAP_KEY && inputs.onMap !== undefined) {
        inputs.onMap();
        return true;
      }
      if (name.toLowerCase() === SHIP_SHEET_KEY) return openShipSheet();
      if (playing.key(name)) return true;
      const shipKey = name.length === 1 ? SHIP_KEYS[name.toLowerCase()] : undefined;
      if (shipKey !== undefined) return flyShipBy(shipKey[0], shipKey[1]);
      const action = Object.hasOwn(actions, name) ? actions[name] : undefined;
      action?.();
      return action !== undefined;
    },
    universe: () => (universeTold !== null && universeTold.fade > 0 ? universeTold : null),
    web: () => (universeTold !== null && (universeTold.web ?? 0) > 0 ? universeTold : null),
    bodies: () => universeTold?.bodies ?? 1,
    groups: () => groupsTold,
    heart: () => heartTold,
    fieldPan: () => (inputs.target.stop === 'outer' ? fieldPan : NO_PAN),
    stillRedraws: () => stillRedraws,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setObstacles: (circles) => {
      obstacles = circles;
    },
    justGestured,
    tapBare: (event) => {
      if (justGestured()) return;
      // A press with no point (a keyboard's) is on no land: it is bare ground.
      const { pageX, pageY } = event.nativeEvent;
      const at = Number.isFinite(pageX) && Number.isFinite(pageY) ? local(event) : null;
      const regionId = at === null ? null : (regionAtLast?.(at.x, at.y) ?? null);
      const onGlobe =
        at !== null && globeLast !== null && Math.hypot(at.x - globeLast.x, at.y - globeLast.y) <= globeLast.radiusPx;
      const tap = bareTapOf(inputs.target.stop, regionId, { mapOpens: inputs.onMap !== undefined, onGlobe });
      if (tap.kind === 'region') void inputs.session.focus(tap.id);
      else if (tap.kind === 'land') void inputs.session.land();
      else if (tap.kind === 'map') inputs.onMap?.();
    },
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
      inputs.onCut?.('skip');
    },
    interrupt: () => stopMoving(),
    dock(stationId) {
      if (inputs.onStation === undefined) return;
      const station = anchors.find((anchor) => anchor.id === stationId && anchor.kind === 'station');
      const away = flying || pinch.pinching() || ship.vis <= PRESENT_VIS;
      const atOnce =
        inputs.play !== true || station === undefined || inputs.reducedMotion || docking !== null || held !== null;
      if (atOnce || away) {
        // A second press, or one on another station, while the ship docks: it is no longer falling there.
        if (docking !== null) ship = landShip(ship);
        docking = null;
        tell(`station pressed → opens ${nameOf(stationId)}`);
        inputs.onStation(stationId);
        return;
      }
      // The ship falls to the station's side as it falls into a body let go near it (`ship-motion.ts`), and the room opens
      // when it arrives (`afterFrame`).
      if (ship.falling !== null) ship = landShip(ship);
      docking = { id: stationId, opensAt: seconds + DOCK_SECONDS };
      ship = { ...ship, free: true, falling: stationId, candidate: stationId };
      tell(`docking at ${nameOf(stationId)}`);
    },
    dispose() {
      // A stage that has gone holds nothing: no body takes, and no key's rest drops, a ship it held.
      if (keyHeld) held = null;
      stopKeys();
      playing.dispose();
      docking = null;
      clearTimeout(wheelTimer);
      wheelTimer = undefined;
      wheelResting = false;
      stopMoving();
      // The ship it left loose is not loose on the next stage: the screen takes the chip away with it.
      if (looseTold) {
        looseTold = false;
        inputs.onShipLoose?.(false);
      }
    },
  };
}
