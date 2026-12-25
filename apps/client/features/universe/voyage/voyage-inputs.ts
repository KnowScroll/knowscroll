/**
 * What the screen hands the stage's controller (`voyage-controller.ts`) on every render. Types only.
 */
import type { FlightLeg } from '../frame-rate/frame-meter';
import type { RigFocus } from '../space/camera-rig';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import type { BirthHolder } from './birth/birth-holder';
import type { Stands } from './ground-home';
import type { VoyageTarget } from './ladder';
import type { Point } from './outer/friend-field';
import type { OuterStop } from './outer/outer-stop';
import type { GlobeRoom } from './voyage-chains';
import type { FallIn, VoyageGalaxies, VoyageGroups, VoyagePlanet } from './voyage-control';

/** A width and a height, in layout points. */
export type Size = { readonly width: number; readonly height: number };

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
  /** The band a globe seen from orbit must keep within (`VoyageControl.globeRoom`). */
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
