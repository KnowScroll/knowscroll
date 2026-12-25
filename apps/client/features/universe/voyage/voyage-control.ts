/**
 * What the trial's stage and the camera driver say to each other. The stage's controller owns a {@link VoyageControl}
 * and changes it as the person moves; the driver (`voyage-driver.ts`) reads it on every frame and reports back after
 * each one (`afterFrame`). Types only, so both sides may import it without three.js reaching the main bundle.
 */
import type { Chart, GlobeWorld } from '@knowscroll/scene-core';
import type { PlanetPalette } from '../planet/planet-palette';
import type { RigFocus } from '../space/camera-rig';
import type { GroupStop, VoyageTarget } from './ladder';
import type { GroupPlacement } from './groups/group-layout';
import type { GroupIndex } from './groups/group-view';
import type { GlobeRoom } from './voyage-chains';
import type { LandmarkPoint } from './landmark-points';
import type { DrawnShip } from './ship-motion';
import type { LabelPoint } from './world-texture';
import type { BirthHolder } from './birth/birth-holder';
import type { GalaxyWorldData } from './galaxy/galaxy-data';
import type { MomentState } from './galaxy/galaxy-moment';
import type { GalaxyDisc } from './galaxy/galaxy-scene';

/**
 * An account's groups as the camera reads them (#871): which star is in which cluster, where each group sits, and the group
 * in view (the one the person is at, else was last at, else their home supercluster), which the web and a flight from a star
 * measure from. Absent or null for an account with no groups, where none of it is drawn.
 */
export interface VoyageGroups {
  readonly index: GroupIndex;
  readonly placement: GroupPlacement;
  readonly inView: GroupStop;
}

/**
 * The galaxies of your own Universe (#928), as the driver draws them and the camera's chains stand on them. The key is the
 * same for the same galaxies as drawn, so the driver builds them again only when something drawn of one changes.
 */
export interface VoyageGalaxies {
  readonly key: string;
  readonly worlds: readonly GalaxyWorldData[];
}

/**
 * The moment of promotion playing in the galaxy `systemId` (#984): the stage hands the driver the moment's own clock, and the
 * driver draws it where the camera rests at that galaxy's stop. The moment's time starts at 0 on the first frame the driver
 * draws it.
 */
export interface GalaxyMomentRun {
  readonly systemId: string;
  /**
   * The moment's state at its own time `seconds`, or undefined once it and its caption are over. The same object every time,
   * filled in place (`GalaxyMoment.at`).
   */
  readonly at: (seconds: number) => MomentState | undefined;
  /** This frame is a cut (a skip): the camera has moved in one step, so no time has passed for the sky's streaking. */
  readonly cut: () => boolean;
  /**
   * The moment has not yet ended: while it is true the stage takes no touch and no key of its own. False from the moment it
   * reaches the galaxy (`done`): its last sentence is then only an overlay and the stage is the person's again.
   */
  readonly live: () => boolean;
}

/**
 * The fall into the black hole of the galaxy `systemId` (#983), held by the stage while it runs. The driver holds the camera at
 * the hole's stop as it says, and tells it after each frame where the hole was drawn. Only at that galaxy's heart: anywhere else
 * the driver draws nothing of it.
 */
export interface GalaxyFallRun {
  readonly systemId: string;
  /**
   * What the fall holds at scene time `t`, or null while no fall runs (its camera is then the stage's): how far the camera stands
   * from the hole, how far the fall has turned the galaxy, and what the frame needs.
   */
  readonly at: (t: number) => FallHold | null;
  /** A frame was drawn at scene time `t`; `heart` is where the hole stood in it (null where it was not drawn). */
  readonly drawn: (t: number, heart: HeartOnScreen | null) => void;
  /** The frame of the galaxy that was just drawn, to smear (web only): called only while `at` asks for it (`FallHold.snapshot`). */
  readonly snapshot: (canvas: HTMLCanvasElement) => void;
  /** A key (a letter, an arrow): true when the fall took it. */
  readonly key: (name: string) => boolean;
  /** A fall is running: the stage takes no touch and no key of its own, and the ship stands aside. */
  readonly live: () => boolean;
}

/** What a fall holds of the frame at one moment. */
export interface FallHold {
  /** How far the camera stands from the hole, scene units. */
  readonly distance: number;
  /** How far the fall has turned the galaxy since it began, radians. */
  readonly turn: number;
  /** The camera is going in (the dive): the deep field streaks with it, as in a flight. */
  readonly flying: boolean;
  /** Something opaque covers the galaxy (the plunge, the inside, the jet): it is not drawn. */
  readonly covered: boolean;
  /** The frame is wanted for the smear. */
  readonly snapshot: boolean;
}

/** The black hole of the galaxy the camera is at, as the last frame drew it: where its named button stands. */
export interface HeartOnScreen {
  readonly systemId: string;
  /** "The heart of …" */
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  /** In front of the camera and drawn (the hole fades in as the galaxy grows). */
  readonly visible: boolean;
  /** How strongly "The heart of …" is written: only while the hole is small. */
  readonly nameShare: number;
  /** How the hole's disc is turned on the screen: the fall draws its matter in the disc's plane. */
  readonly disc: GalaxyDisc;
}

/** The planet the camera is at or going to, ready to be drawn as one world. */
export interface VoyagePlanet {
  /** Changes when the world or what is charted on it changes: the texture is painted again. */
  readonly key: string;
  readonly planetId: string;
  readonly world: GlobeWorld;
  readonly chart: Chart;
  readonly palette: PlanetPalette;
  /** Each formed region's name point, and its name. */
  readonly labels: readonly LabelPoint[];
  readonly names: ReadonlyMap<string, string>;
  /** Where the landmarks earned on it stand: none on a friend's planet. */
  readonly landmarks: readonly LandmarkPoint[];
}

/**
 * The camera falls into its stop from farther out instead of standing there: how a friend's Universe opens after the
 * crossing film (the prototype's `go`). Each `id` falls once, from `fromScale` times the stop's distance, with no ship.
 */
export interface FallIn {
  readonly id: number;
  readonly fromScale: number;
  /** This Universe was fallen into before: the fall is quicker. */
  readonly again: boolean;
}

/**
 * What the screen tells the driver, by reference: it is read on every frame, so the screen changes it without
 * rebuilding the renderer.
 */
export interface VoyageControl {
  target: VoyageTarget;
  /** How far the person has dragged what is in front of them, in layout points. */
  turn: { readonly x: number; readonly y: number };
  /** The planet to draw as one world when the camera is at it, once its world and chart are ready. */
  planet: VoyagePlanet | null;
  /** The planets of the star the camera is at: near a planet, the others step aside so its world fills the view. */
  siblings: readonly string[];
  /** Cut to each stop instead of flying, paint a world's texture in one frame, and do not spin the globe. */
  reducedMotion: boolean;
  /** What the whole-universe stop looks at, as the map's rig takes it. */
  universeFocus: Extract<RigFocus, { kind: 'universe' }>;
  /** How far anything of the universe is drawn from its focus's centre, forming clouds included (`UniverseSpace.wholeReach`); absent, the focus's own reach. */
  wholeReach?: number;
  /**
   * Your own Universe has a web stop (3D, at least one star): the driver draws the whole web (`web/`), the outer stop is
   * measured from it, and the universe's report carries the web's and the bodies' shares. Absent or false, none of it.
   */
  web?: boolean;
  /** The account's superclusters and clusters: the driver draws the supercluster layer and the chains pass through them. */
  placeGroups?: VoyageGroups | null;
  /** The account's galaxies, where the groups read names any: the driver draws them and the chains pass through them. */
  galaxyWorlds?: VoyageGalaxies | null;
  /**
   * The moment of promotion playing now, or null for none. Set by the stage (`galaxy-moment-stage.tsx`) as the moment starts
   * and ends, not on every render. The driver plays it only while the camera rests at that galaxy's stop; anywhere else it
   * draws nothing of it.
   */
  galaxyMoment?: GalaxyMomentRun | null;
  /**
   * The fall into a black hole that runs now, or null for none (`galaxy-fall-stage.tsx`). Set by the stage as the layer is there;
   * the driver holds the camera only while the target is that galaxy's heart and the run says so (`FallHold`).
   */
  galaxyFall?: GalaxyFallRun | null;
  /**
   * The band of the screen a planet's globe seen from orbit must keep within: a short phone's chips leave its caption no
   * room under a globe of the usual size, so the camera holds a smaller one, and raises it if it must (`globeHold`).
   * Absent or null, its usual size and place.
   */
  globeRoom?: GlobeRoom | null;
  /** What a star's stop looks at, as the map's rig takes it; undefined for a star the map does not hold. */
  systemFocus: (systemId: string) => Extract<RigFocus, { kind: 'system' }> | undefined;
  /** How far the view leans with the ship, in layout points (0, 0 when it does not). */
  lean: { readonly x: number; readonly y: number };
  /**
   * A multiple of the camera's distance at rest, from how far into the sky the ship is flown (`ship-depth.ts`, at most a few
   * per cent either way): under 1 is forward. Absent or 1 where the view does not move with the ship's depth (the outer
   * stop, the ground, reduced motion). A flight ignores it.
   */
  dolly?: number;
  /**
   * A pinch's zoom: at rest the camera stands at its stop's distance times `scale`, following the fingers (more than 1
   * is farther), and going in it turns toward `toward`, the place under the fingers that a pinch in would go to. It is
   * kept after the fingers lift until the flight they asked for starts, so that flight leaves from where the camera
   * is; null when no pinch holds the camera, and the camera eases back to its stop.
   */
  zoom: { readonly scale: number; readonly toward: string | null } | null;
  /**
   * The star or planet a finger, a mouse or the keyboard is on (its name button), or null: the driver lights it softly
   * (`touch-light.ts`). The stage sets it with the controller's `setLit`.
   */
  lit?: string | null;
  /** How many times the person asked to skip a flight: the driver ends the flight under way when this grows. */
  skips: number;
  /** A fall into the stop to make, once per id; absent or null for none. Under reduced motion there is no fall. */
  fallIn?: FallIn | null;
  /**
   * New stars and planets held back for a birth in the sky, and the birth under way (`birth/`): asked every frame how
   * big each place is drawn, and told where the core was drawn. Absent or null where no story is told in the sky.
   */
  birth?: BirthHolder | null;
  /**
   * The play at a star in your own Universe (`play/`): the sun a finger drags and the planets trailing it, drawn moved by
   * these offsets. Absent or null when nothing is played with: everything is drawn where it was built.
   */
  starPlay?: StarPlayFrame | null;
  /**
   * The dust motes among your stars, and the finger stirring them (null: none stirs). Absent or null where there are no
   * motes: a friend's Universe, the gallery.
   */
  motes?: { readonly stir: { readonly x: number; readonly y: number } | null } | null;
  /** Called after each frame drawn: the screen moves the ship with the frame and says where to draw it, if anywhere. */
  afterFrame?: (frame: VoyageFrame) => DrawnShip | null;
}

/** What the play at a star draws: by how much the sun and each of its planets are moved, in layout points (x right, y down). */
export interface StarPlayFrame {
  readonly systemId: string;
  readonly sun: { readonly x: number; readonly y: number };
  readonly planets: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
}

/** Where a planet's globe was drawn on screen, in layout points. */
export interface GlobeOnScreen {
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

/**
 * Where the whole universe was drawn on screen, in layout points, with how much of the friends' field it shows: `fade`
 * is 0 from the universe's own stop in and 1 from well past it, so the field comes in as a pinch spreads past the
 * universe. It carries the lean, so the field moves with the 3D universe.
 */
export interface UniverseOnScreen extends GlobeOnScreen {
  readonly fade: number;
  /**
   * Where there is a web stop: how much of the web is drawn, 0 to 1 (`web/web-look.ts`): all of it from the web stop out,
   * thinning as the camera comes in, gone at the universe stop. With it `x` and `y` are where your stars' knot is, and
   * `radiusPx` the web's radius. Absent where there is no web.
   */
  readonly web?: number;
  /** Where there is a web stop: how much of the stars' bodies is drawn, 0 to 1; 1 from the universe stop in. Absent where there is no web. */
  readonly bodies?: number;
}

/** Where a supercluster or a cluster's centre was drawn on screen, in layout points, and how wide its nominal radius is there. */
export interface GroupOnScreen {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
}

/**
 * The centres of the groups the camera is at or between, as the last frame drew them: every supercluster while the web or a
 * supercluster is in play, and the clusters of the supercluster in view while a supercluster or a cluster is. Null when
 * no group stop is in play (a friend's Universe, a star or below).
 */
export interface GroupsOnScreen {
  readonly superclusters: readonly GroupOnScreen[];
  readonly clusters: readonly GroupOnScreen[];
}

/** What the screen learns after each frame. */
export interface VoyageFrame {
  /** Seconds since the last frame, at most 0.1. */
  readonly dt: number;
  /** A flight is under way: the ship is not drawn. */
  readonly flying: boolean;
  /** The flight under way is a fall into the stop ({@link VoyageControl.fallIn}): no flight line is shown for it. */
  readonly falling?: boolean;
  /** Where the planet's globe is on screen, when it is drawn. */
  readonly globe: GlobeOnScreen | null;
  /** Where the sun of the star the camera is at is on screen, at a star stop; absent or null anywhere else. */
  readonly sun?: GlobeOnScreen | null;
  /**
   * Where the whole universe is on screen, when the camera is at or going to the universe or the outer stop, or a flight
   * is leaving one of them; null from a star in (and absent where nothing asks for it).
   */
  readonly universe?: UniverseOnScreen | null;
  /** Where the groups' centres are on screen (see {@link GroupsOnScreen}); absent or null where no group stop is in play. */
  readonly groups?: GroupsOnScreen | null;
  /** Where the black hole of the galaxy the camera is at stands on screen; absent or null anywhere else. */
  readonly heart?: HeartOnScreen | null;
  /** The size of the view, in layout points. */
  readonly size: { readonly width: number; readonly height: number };
  /** How many shader programs three.js holds now, for the frame-rate readout: a rise during a flight is a link. */
  readonly programs: number;
  /**
   * The opened region whose land is under a point of the screen on the ground, or null for the sea, land not reached,
   * and anything the screen does not name (`ground-hit.ts`). Absent when no world is drawn. It never says that closed
   * land is there.
   */
  readonly regionAt?: (x: number, y: number) => string | null;
  /**
   * How fast the camera is falling toward or climbing away from what it looks at, eased: 0 at rest, 1 at full speed
   * (the prototype's `thrust`, from the change of the log of the camera's distance). The screen closes in the edges of
   * the sky with it. Always 0 under reduced motion.
   */
  readonly thrust?: number;
  /**
   * The pale veil of landing on a planet's ground or lifting off it, 0 to its peak in the middle of such a flight (the
   * prototype's `entry`); 0 for every other flight and at rest.
   */
  readonly entry?: number;
}
