/**
 * The camera of the Universe's trial look, after the design prototype (`Universe.dc.html`, Round 7.3): one camera that
 * moves along the ladder (ground, planet, star, the whole universe) and flies between stops, the planet you are at drawn
 * as one world, the person's ship drawn over it, and the names of the planet's regions as anchors. It drives the map's
 * existing scene (`SpaceCameraDriver`) and adds to it; it does not build a second one.
 *
 * It is made of parts, each in its own file: where places stand for the camera (`voyage-chains.ts`, pure), how a flight
 * moves between them (`flight.ts`, pure), which way the camera looks and where it stands (`voyage-view.ts`), the planet
 * drawn as one world (`planet-close-up.ts`) and the ship (`ship-layer.ts`). This file holds the flight under way and
 * puts the parts together each frame. It and its parts are the only files of the voyage that import `three`: they are
 * loaded on demand by `voyage-loader.ts`, so the screen and the controller never reach them at runtime.
 */
import * as THREE from 'three';
import type { Vec3 } from '../space/camera-rig';
import { lerp, smooth } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { SpaceCameraDriver } from '../space/space-renderer';
import { flightAt, planFlight, type FlightPlan } from './flight';
import { starPoint, planetPoint } from './galaxy/galaxy-data';
import { createGalaxyLayer, type GalaxyLayerFrame } from './galaxy/galaxy-layer';
import { neighboursShare } from './galaxy/galaxy-look';
import type { MomentState } from './galaxy/galaxy-moment';
import { formerStarDistance, galaxyDistances, PLANET_RADIUS, SCALE_A } from './galaxy/galaxy-stops';
import { turnOf } from './galaxy/galaxy-data';
import { createGroupLayer, openness, stopScaleOf, type GroupState } from './groups/group-layer';
import { sceneryShare, starsLitShare } from './groups/cluster-phone';
import { SUPERCLUSTER_RADIUS } from './groups/group-layout';
import { chainsOf, clusterAtTarget, specsOf, superclusterAt, superclusterOfGroup } from './groups/group-view';
import { STOPS, targetKey, type Stop, type VoyageTarget } from './ladder';
import { createPlanetCloseUp } from './planet-close-up';
import { createMotesLayer, motesShare, type MotesFrame } from './play/motes-layer';
import { createStarPlayScene } from './play/star-play-scene';
import { projectDisc, projectToScreen } from './screen-projection';
import { createShipLayer } from './ship-layer';
import { createSkyBend } from './sky-bend';
import { createStandApart } from './stand-apart-scene';
import { createStarBoxes } from './star-boxes';
import { stepLights, type Lights } from './touch-light';
import {
  chainOf,
  clusterStopDistance,
  focalOf,
  peakOf,
  planetDistances,
  superclusterStopDistance,
  webRadiusOf,
  type ChainPlaces,
  type GalaxyChains,
  type GroupChains,
  type PlacedChain,
  type ViewSize,
  globeHold,
} from './voyage-chains';
import { drawBodies } from './web/web-bodies';
import { createWebLayer } from './web/web-layer';
import { webLookAt, type WebLook } from './web/web-look';
import type {
  GlobeOnScreen,
  GroupOnScreen,
  GroupsOnScreen,
  UniverseOnScreen,
  GalaxyMomentRun,
  FallHold,
  VoyageControl,
  VoyageGalaxies,
  VoyageGroups,
  VoyagePlanet,
} from './voyage-control';
import { fieldOfView, heldOffset, placeCamera, vec, viewDirection } from './voyage-view';

/** How fast the camera eases back to its stop after a pinch lets go of it without moving a stop (per second). */
const ZOOM_RELAX_RATE = 6;
/**
 * How fast the camera at rest follows a change of its stop's own distance (the room under a planet's globe changing
 * as chips come and go, or the screen turning), per second: it eases there, never jumps.
 */
const ROOM_EASE_RATE = 4;
/** A stop's distance that changed by more than this share during a flight is eased into after it lands. */
const ROOM_MOVED = 1e-6;
/** A pinch never takes the camera nearer a planet's centre than this many of its radii. */
const NEAREST_RADII = 1.15;
/** Pinched in to this share of its stop's distance, the camera aims wholly at the place under the fingers (1 / 1.4, the step). */
const AIMED_AT_ZOOM = 0.714;
/** An aim turned less than this toward a pinch's place is back on its stop. */
const AIM_FORGOTTEN = 1e-3;
/**
 * Two fingers that come down mid-flight make the rest of the flight this many times faster, so the camera reaches its
 * stop and the fingers take it from there. The prototype cancels the flight where it is (`zoomTo`); here a stop is the
 * only place the camera can rest, so it hurries to one instead of standing still between two.
 */
const PINCH_HURRY = 4;
/** How fast the hurry comes and goes, per second: a flight speeds up over a few frames, never in one. */
const HURRY_RATE = 8;
/**
 * How fast the camera goes to where the fingers have taken the zoom, per second, when a flight they hurried lands: they
 * may have spread or closed while it flew, and the camera must not jump there in one frame.
 */
const CATCH_UP_RATE = 10;
/** The camera has caught up with the fingers once its zoom is within this share of theirs. */
const CAUGHT_UP = 0.01;

/**
 * The edges of the sky close in with the speed of the camera's fall or climb (the prototype's `thrust`): full at a
 * change of the log of its distance of 2 a second, eased at 5 a second, and dropped once this faint at rest.
 */
const THRUST_GAIN = 0.5;
const THRUST_RATE = 5;
const THRUST_GONE = 0.01;
/** The pale veil of landing and lifting off at its peak, halfway (the prototype's `0.55 · sin(πq)`). */
const ENTRY_PEAK = 0.55;

/** A place as a flight remembers it: its stop, star and planet (a region's ground is its planet's). */
const placeKeyOf = (target: VoyageTarget): string =>
  `${target.stop}|${target.groupId ?? ''}|${target.systemId ?? ''}|${target.planetId ?? ''}|${target.stop === 'planet' ? (target.regionId ?? '') : ''}|${target.heart === true ? 'heart' : ''}`;

/** `value` held between 0 and 1. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The whole universe as a target: what the outer layer is placed on, whichever of its stops the camera is at. */
const UNIVERSE_TARGET: VoyageTarget = { stop: 'universe', systemId: null, planetId: null, regionId: null };
/** The web stop as a target: where the friends' field is measured from when the screen has a web stop. */
const WEB_TARGET: VoyageTarget = { stop: 'web', systemId: null, planetId: null, regionId: null };
/** The friends' field is fully in from this many times the universe stop's distance ... */
const FIELD_FULL_AT = 2.1;
/** ... and gone at this many (the prototype's `smooth(1.15, 2.1, d / d0)`). */
const FIELD_GONE_AT = 1.15;
/** The stops that look at the whole universe: the friends' field is drawn over any of them. */
const seesUniverse = (stop: Stop | null): boolean => stop === 'universe' || stop === 'web' || stop === 'outer';

/** The stops where the groups' centres are named and tapped: the web (superclusters) and the group stops themselves. */
const showsGroups = (stop: Stop | null): boolean => stop === 'web' || stop === 'supercluster' || stop === 'cluster';

/**
 * The dust motes fill a disc this many times the reach of the stars they float among (the prototype's `RC + 260`, at
 * least 520, over a first stars' patch of about 300).
 */
const MOTES_REACH = 1.6;

/**
 * The drawn supercluster fades out between these shares of a cluster stop's distance, so it is gone by the time the camera
 * is down at a star (a star stands at a fifth of a cluster's distance or less) and whole from a cluster stop out.
 */
const GROUP_GONE_AT = 0.25;
const GROUP_WHOLE_AT = 0.9;

/** What the last pose says of the whole universe, so the frame after it can say where it is on screen. */
interface UniverseSighting {
  readonly point: Vec3;
  /**
   * The distance the friends' field is measured from (the universe's own stop; with a web stop, that stop), the distance of
   * the universe's own stop, and the camera's distance now.
   */
  readonly restDistance: number;
  readonly universeRest: number;
  readonly distance: number;
  readonly focal: number;
  /** How far anything of the universe (the web, with a web stop) is drawn from `point`, in scene units. */
  readonly reach: number;
  /** What is drawn of the web and of the bodies; null where the screen has no web stop. */
  readonly look: WebLook | null;
}

/** A flight under way: its plan, how far through it is (seconds of flight, which a pinch can hurry) and the target it leaves. */
interface Flight {
  readonly plan: FlightPlan;
  /** Null until its first frame, which is its start. */
  elapsed: number | null;
  readonly from: VoyageTarget;
  /** A fall into the stop the camera is at, not a flight between two ({@link VoyageControl.fallIn}). */
  readonly fall?: boolean;
}

/**
 * The camera of the trial look (see the top of this file), made for one screen's {@link VoyageControl}. It is attached to
 * each scene the renderer builds, poses the camera every frame, draws the person's ship over the scene after it, and
 * gives the regions of the planet's globe back as anchors. `dispose` removes the globe and frees what it holds.
 */
export function createVoyageDriver(control: VoyageControl): SpaceCameraDriver {
  const closeUp = createPlanetCloseUp(control);
  const shipLayer = createShipLayer();
  const skyBend = createSkyBend();
  const standApart = createStandApart();
  const starBoxes = createStarBoxes();
  const webLayer = createWebLayer();
  const groupLayer = createGroupLayer();
  const starPlayScene = createStarPlayScene();
  const motesLayer = createMotesLayer();
  const galaxyLayer = createGalaxyLayer();
  /** The galaxies the layer was last made from, and the chains over them: by identity, so a frame makes none. */
  let galaxiesDrawn: VoyageGalaxies | null = null;
  let galaxyChainsFor: VoyageGalaxies | null = null;
  let galaxyChainsMade: GalaxyChains | undefined;
  /** How far falls into black holes have turned each galaxy (`FallHold.turn`, kept after the fall), by system id. */
  const turnedByFalls = new Map<string, number>();
  /** What this frame's pose tells the galaxy layer, for `drawScene` (which comes after it, with the camera placed). */
  const galaxyFrame: { -readonly [K in keyof GalaxyLayerFrame]: GalaxyLayerFrame[K] } = {
    t: 0,
    motion: true,
    size: { width: 1, height: 1 },
    focusDistance: 1,
    share: 1,
    inside: false,
    near: null,
    moment: null,
    turned: turnedByFalls,
  };
  /**
   * The moment of promotion (#984): the run the driver is playing and when (scene seconds) it drew its first frame, the run
   * that has told it is done, and the galaxy the layer holds the star it was for.
   */
  let momentRun: GalaxyMomentRun | null = null;
  let momentStartedAt = 0;
  let momentFinished: GalaxyMomentRun | null = null;
  let formerDrawn: string | null = null;
  /** The galaxy was just built with the star it was: its programs are taken before the frame that draws it (`render`). */
  let formerWarm = false;
  /** The moment's state this frame and whether the frame is its first or a cut; set by `momentNow`, read by `pose`. */
  let momentCut = false;
  /**
   * The moment of promotion of the galaxy the camera rests at, for the scene time `t`: its state, or null while it does not
   * play (nothing is set, the camera is not resting at that galaxy's stop, a flight is under way, reduced motion, or it and
   * its caption are over). It plays only at rest at the galaxy's own stop, never at its heart; the stage never moves the
   * camera for it. The moment's own clock starts at the first frame it is drawn.
   */
  const momentNow = (t: number): MomentState | null => {
    const run = control.galaxyMoment ?? null;
    const at = control.target;
    momentCut = false;
    if (
      run === null ||
      flight !== null ||
      control.reducedMotion ||
      at.stop !== 'galaxy' ||
      at.heart === true ||
      at.systemId !== run.systemId ||
      galaxiesOf()?.has(run.systemId) !== true
    )
      return null;
    if (momentRun !== run) {
      momentRun = run;
      momentStartedAt = t;
      momentCut = true;
    }
    const state = run.at(t - momentStartedAt);
    if (run.cut()) momentCut = true;
    if (state === undefined) return null;
    if (state.done) momentFinished = run;
    return state;
  };
  /**
   * The fall into a black hole (#983). `fallHeld`: the last frame's camera was the fall's, so when it lets go with the target
   * unchanged (Back, before the plunge) the camera flies back to the stop from where it was. `fallBase`: how far the galaxy had been
   * turned by earlier falls when this one began; what a fall turns it by is kept in `galaxyFrame.turned`, so nothing jumps back.
   */
  let fallHeld = false;
  let fallBase = 0;
  /** This frame's fall covers the galaxy (it is not drawn), and wants the frame it draws to smear. */
  let fallCovered = false;
  let fallSnapshot = false;
  /**
   * What the fall holds at scene time `t`: only where the camera rests at the heart of the galaxy the run is for (never in a flight,
   * never under reduced motion, which has no fall camera: the field that covers the galaxy is one still frame). Null otherwise.
   */
  const fallNow = (t: number): FallHold | null => {
    const run = control.galaxyFall ?? null;
    const at = control.target;
    if (
      run === null ||
      flight !== null ||
      control.reducedMotion ||
      at.stop !== 'galaxy' ||
      at.heart !== true ||
      at.systemId !== run.systemId ||
      galaxiesOf()?.has(run.systemId) !== true
    )
      return null;
    return run.at(t);
  };
  /**
   * What the motes are drawn with, changed in place each frame. The disc is the last place that had one, kept while the
   * place in view has none of its own (a supercluster), so they fade rather than jump; `motesDisc` says whether there is.
   */
  const motesFrame: { -readonly [K in keyof MotesFrame]: MotesFrame[K] } & { centre: [number, number, number] } = {
    centre: [0, 0, 0],
    radius: 0,
    share: 0,
    stopDistance: 1,
    stir: null,
    reducedMotion: false,
    dt: 0,
  };
  let motesDisc = false;
  /** What the disc was last worked out for: it is worked out again only when one of these changes. */
  let motesFor: {
    readonly target: string;
    readonly groups: VoyageGroups | null | undefined;
    readonly focus: VoyageControl['universeFocus'];
    readonly reach: number | undefined;
    readonly width: number;
    readonly height: number;
  } | null = null;
  /** The groups the layer was last made from. */
  let groupsDrawn: VoyageGroups | null = null;
  /** The groups the chains were last made from, and the chains: by identity, so a frame makes none. */
  let chainsSource: VoyageGroups | null = null;
  let chainsMade: GroupChains | undefined;
  /** The stars' bodies were drawn smaller than built in the last frame: the next frame that wants them whole puts them back. */
  let bodiesShrunk = false;
  /** The scene the driver was last attached to, and the one whose globe program has been compiled. */
  let attachedTo: BuiltSpace | null = null;
  let compiledFor: BuiltSpace | null = null;
  /** The light each place a finger is on (or was a moment ago) has now (`touch-light.ts`). */
  const lights: Lights = new Map();
  /** How much the stars of a cluster were lit as they stand in the last frame: when it falls to 0 they are put back once. */
  let starsLitDrawn = 0;
  /** Scene time of the last frame, for its length. */
  let lastT: number | null = null;
  /** The length of the last frame, for the screen's ship. */
  let lastDt = 0;
  /** {@link targetKey} of the screen's target as last seen: a different one starts a flight. */
  let currentKey = '';
  /** Where the camera is: the places it is in, what it looks at and how far away, as of the last frame. */
  let station: { ids: readonly string[]; focus: Vec3; distance: number } | null = null;
  /** The target the camera was last sent to: what the next flight leaves. */
  let arrived: VoyageTarget | null = null;
  let flight: Flight | null = null;
  /** The pinch's zoom as drawn: the screen's while a pinch holds the camera, easing back to 1 when it lets go. */
  let zoom = 1;
  /** How far the camera's aim has turned toward the place a pinch in would go to (0 to 1), easing back with the zoom. */
  let aim = 0;
  /** Where the camera turns its aim while pinched in: the place's own point, as its stop would look at it. */
  let aimPoint: Vec3 | null = null;
  /**
   * A pinch held the camera in the last frame. The screen lets go of the pinch in the same moment it changes place,
   * so the flight that starts then is known to be a pinch's by this.
   */
  let pinchedLastFrame = false;
  /**
   * The places flown to in this session, by stop, star and planet (a region's ground counts as its planet's): a flight
   * back to one is quicker (the prototype's `seen`).
   */
  const flownTo = new Set<string>();
  /** The camera's distance in the last frame, for how fast it changes ({@link thrust}). */
  let lastDistance: number | null = null;
  /** The stop's distance the camera stands at, at rest, eased toward the target's ({@link ROOM_EASE_RATE}); null in a flight. */
  let restDistance: number | null = null;
  /** How far up the globe at its stop is raised from its `heldAt`, in layout points, eased (`globeHold`). */
  let lift = 0;
  /** This frame put the camera straight at its stop (a skip, a cut, the first frame): the lift goes there too. */
  let cutToStop = true;
  /** How fast the camera's distance changes, eased (the prototype's `thrust`); 0 at rest. */
  let thrust = 0;
  /** The pale veil of a flight down to a planet's ground or up from it, as of the last frame. */
  let entry = 0;
  /** {@link VoyageControl.skips} as last seen: a larger count ends the flight under way. */
  let skipsSeen = 0;
  /** The {@link VoyageControl.fallIn} id last made (or passed over under reduced motion): each falls once. */
  let fallSeen: number | null = null;
  /** How much faster than planned the flight under way runs: 1, or toward {@link PINCH_HURRY} while fingers pinch. */
  let hurry = 1;
  /** A flight landed under fingers that pinch: the zoom eases to theirs, at {@link CATCH_UP_RATE}, instead of jumping. */
  let catchingUp = false;
  /** Where the whole universe is, while the camera is at or going to the universe or past it, or leaving them; else null. */
  let sighting: UniverseSighting | null = null;
  const universeCentre = new THREE.Vector3();
  const motesCentre = new THREE.Vector3();
  /** The last planet the screen gave: kept while a flight leaves it, so its globe does not drop to the painted body. */
  let lastPlanet: VoyagePlanet | null = null;
  /** The planet drawn as a world now: the screen's, or the one a flight is still leaving. */
  const worldPlanet = (): VoyagePlanet | null => {
    if (control.planet !== null) lastPlanet = control.planet;
    else if (flight?.from.planetId !== lastPlanet?.planetId) lastPlanet = null;
    return control.planet ?? lastPlanet;
  };

  // Reused every frame: posing the camera makes no three.js vectors of its own.
  const direction = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  const planetPosition = new THREE.Vector3();
  const bodyAt = (space: BuiltSpace, planetId: string, into: THREE.Vector3) => {
    const body = space.script.planet(planetId);
    if (body === undefined) return undefined;
    return { id: planetId, position: body.object.getWorldPosition(into), radius: body.radius };
  };
  const chainPoint = new THREE.Vector3();
  const chainsFor = (groups: VoyageGroups | null | undefined): GroupChains | undefined => {
    if (groups === null || groups === undefined) return undefined;
    if (chainsSource !== groups || chainsMade === undefined) {
      chainsSource = groups;
      chainsMade = chainsOf(groups.index, groups.placement);
    }
    return chainsMade;
  };
  const groupPlaces = (): { groups?: GroupChains } => {
    const chains = chainsFor(control.placeGroups);
    return chains === undefined ? {} : { groups: chains };
  };
  /** Your galaxies as the chains read them: where each one's stars and their planets stand at this frame's time and turn. */
  const galaxiesOf = (): GalaxyChains | undefined => {
    const worlds = control.galaxyWorlds;
    if (worlds === null || worlds === undefined || worlds.worlds.length === 0) return undefined;
    if (galaxyChainsFor !== worlds || galaxyChainsMade === undefined) {
      galaxyChainsFor = worlds;
      const byId = new Map(worlds.worlds.map((world) => [world.systemId, world] as const));
      let measured: {
        readonly width: number;
        readonly height: number;
        readonly at: ReturnType<typeof galaxyDistances>;
      } | null = null;
      const motionOf = (id: string) => {
        const world = byId.get(id)!;
        return { turn: turnOf(world, lastT ?? 0, !control.reducedMotion), t: lastT ?? 0 };
      };
      galaxyChainsMade = {
        has: (id) => byId.has(id),
        distances: (size) => {
          if (measured === null || measured.width !== size.width || measured.height !== size.height)
            measured = { width: size.width, height: size.height, at: galaxyDistances(SCALE_A, size) };
          return measured.at;
        },
        star: (id, topicId) => {
          const world = byId.get(id);
          return world === undefined ? undefined : starPoint(world, topicId, motionOf(id));
        },
        planet: (id, topicId, facetId) => {
          const world = byId.get(id);
          return world === undefined ? undefined : planetPoint(world, topicId, facetId, motionOf(id));
        },
        planetRadius: PLANET_RADIUS * SCALE_A.starScale,
      };
    }
    return galaxyChainsMade;
  };
  const galaxyPlaces = (): { galaxies?: GalaxyChains } => {
    const chains = galaxiesOf();
    return chains === undefined ? {} : { galaxies: chains };
  };
  const placesOf = (space: BuiltSpace): ChainPlaces => ({
    universeFocus: control.universeFocus,
    ...(control.wholeReach === undefined ? {} : { wholeReach: control.wholeReach }),
    systemFocus: control.systemFocus,
    planetAt: (planetId) => {
      const body = bodyAt(space, planetId, chainPoint);
      return body && { position: vec(body.position), radius: body.radius };
    },
    globeRoom: control.globeRoom ?? null,
    ...(control.web === true ? { web: true } : {}),
    ...groupPlaces(),
    ...galaxyPlaces(),
  });

  /**
   * The disc the dust motes fill: round the cluster in view (at a cluster, or a star of it) for an account with groups,
   * else round your whole universe, with the distance of that place's stop. Undefined where neither applies.
   */
  const motesDiscOf = (places: ChainPlaces, size: ViewSize) => {
    const { stop, groupId, systemId } = control.target;
    const groups = places.groups;
    if (groups === undefined) {
      const focus = control.universeFocus;
      const reach = control.wholeReach ?? Math.max(focus.halfWidth, focus.halfDepth);
      return {
        centre: [focus.center.x, 0, focus.center.z] as const,
        radius: reach * MOTES_REACH,
        stopDistance: chainOf(UNIVERSE_TARGET, places, size).stopDistance,
      };
    }
    const clusterId =
      stop === 'cluster' ? (groupId ?? null) : systemId === null ? null : (groups.of(systemId)?.cluster ?? null);
    const spot = clusterId === null ? undefined : groups.spot(clusterId);
    if (clusterId === null || spot === undefined) return undefined;
    return {
      centre: [spot.x, 0, spot.z] as const,
      radius: spot.radius * MOTES_REACH,
      stopDistance: chainOf(
        { stop: 'cluster', groupId: clusterId, systemId: null, planetId: null, regionId: null },
        places,
        size,
      ).stopDistance,
    };
  };

  /** Sets the motes' disc for this frame, working it out again only when what it depends on changed; false: none yet. */
  const placeMotes = (places: ChainPlaces, size: ViewSize): boolean => {
    const same =
      motesFor !== null &&
      motesFor.target === currentKey &&
      motesFor.groups === control.placeGroups &&
      motesFor.focus === control.universeFocus &&
      motesFor.reach === control.wholeReach &&
      motesFor.width === size.width &&
      motesFor.height === size.height;
    if (same) return motesDisc;
    motesFor = {
      target: currentKey,
      groups: control.placeGroups,
      focus: control.universeFocus,
      reach: control.wholeReach,
      width: size.width,
      height: size.height,
    };
    const disc = motesDiscOf(places, size);
    if (disc === undefined) return motesDisc;
    motesFrame.centre[0] = disc.centre[0];
    motesFrame.centre[1] = disc.centre[1];
    motesFrame.centre[2] = disc.centre[2];
    motesFrame.radius = disc.radius;
    motesFrame.stopDistance = disc.stopDistance;
    motesDisc = true;
    return true;
  };

  /** The point a pinch in turns the camera toward: a star's (from the whole universe) or a planet's (from its star). */
  const aimOf = (placeId: string | null, places: ChainPlaces, size: ViewSize): Vec3 | null => {
    if (placeId === null) return null;
    if (places.systemFocus(placeId) !== undefined)
      return chainOf({ stop: 'star', systemId: placeId, planetId: null, regionId: null }, places, size).chain[0]!.point;
    // A pinch in at a supercluster goes to the cluster under the fingers.
    if (places.groups?.spot(placeId) !== undefined)
      return chainOf(
        { stop: 'cluster', groupId: placeId, systemId: null, planetId: null, regionId: null },
        places,
        size,
      ).chain[0]!.point;
    return places.planetAt(placeId)?.position ?? null;
  };

  /**
   * Starts a flight to a new target, or cuts to it on the first frame and under reduced motion. A flight a pinch asked
   * for is quicker: the fingers already moved the camera part of the way. Returns whether the target changed.
   */
  const retarget = (places: ChainPlaces, size: ViewSize, pinched: boolean): boolean => {
    const next = control.target;
    const key = targetKey(next);
    if (key === currentKey) return false;
    currentKey = key;
    const leaving = arrived;
    arrived = next;
    // A ladder that is read again before the person has gone anywhere (an account's groups arriving, so the whole universe
    // becomes its home supercluster) is a cut, not a journey: nothing was flown to yet.
    const rereadHome =
      leaving?.stop === 'universe' && (next.stop === 'supercluster' || next.stop === 'cluster') && flownTo.size === 0;
    if (station === null || leaving === null || control.reducedMotion || rereadHome) {
      flight = null;
      return true;
    }
    const from = chainOf(leaving, places, size);
    const to = chainOf(next, places, size);
    const place = placeKeyOf(next);
    const again = flownTo.has(place);
    flownTo.add(place);
    flight = {
      plan: planFlight({
        fromDistance: station.distance,
        toDistance: to.stopDistance,
        peakDistance: peakOf(from, to),
        launchFocus: station.focus,
        fromChain: from.chain,
        toChain: to.chain,
        touchesGround: next.stop === 'ground' || leaving.stop === 'ground',
        fast: pinched,
        again,
      }),
      elapsed: null,
      from: leaving,
    };
    return true;
  };

  /** The universe's centre on screen as the camera was just posed (`space.camera` is up to date by `render`), with its size and fade. */
  const universeOnScreen = (space: BuiltSpace, size: ViewSize): UniverseOnScreen | null => {
    if (sighting === null) return null;
    const { point, restDistance, distance, focal, reach, look } = sighting;
    const centre = projectToScreen(universeCentre.set(...point), space.camera, size);
    return {
      x: centre.x,
      y: centre.y,
      radiusPx: (reach * focal) / Math.max(distance, 1e-6),
      fade: smooth(FIELD_GONE_AT, FIELD_FULL_AT, distance / restDistance),
      ...(look === null ? {} : { web: look.web, bodies: look.bodies }),
    };
  };

  /** The star whose core the stage draws this frame (`birth/`), and the birth's time; null for none. */
  let coreWanted: { readonly systemId: string; readonly t: number; readonly first: boolean } | null = null;
  const corePoint = new THREE.Vector3();
  /** Where the held or opening star's sun stands on screen, and its size there at full growth; null off screen. */
  const placeCore = (space: BuiltSpace, size: ViewSize) => {
    const holder = control.birth;
    if (holder === undefined || holder === null) return;
    const wanted = coreWanted;
    const anchor =
      wanted === null
        ? undefined
        : space.anchors.find((candidate) => candidate.kind === 'system' && candidate.id === wanted.systemId);
    if (wanted === null || anchor === undefined) {
      holder.placeCore(null);
      return;
    }
    anchor.object.getWorldPosition(corePoint);
    const disc = projectDisc(corePoint, anchor.radius, space.camera, size);
    if (disc === null) {
      holder.placeCore(null);
      return;
    }
    holder.placeCore({ x: disc.x, y: disc.y, sunPx: disc.radiusPx, t: wanted.t, first: wanted.first });
  };
  const sunPoint = new THREE.Vector3();
  /** The sun of the star the camera is at, on screen as the camera was just posed; null anywhere but a star stop. */
  const sunOnScreen = (space: BuiltSpace, size: ViewSize): GlobeOnScreen | null => {
    const { stop, systemId } = control.target;
    // A star of a galaxy is drawn by the galaxy layer; the scene's sun of that system is not drawn.
    if (stop !== 'star' || systemId === null || galaxiesOf()?.has(systemId) === true) return null;
    const anchor = space.anchors.find((candidate) => candidate.kind === 'system' && candidate.id === systemId);
    if (anchor === undefined) return null;
    anchor.object.getWorldPosition(sunPoint);
    return projectDisc(sunPoint, anchor.radius, space.camera, size);
  };

  /**
   * Starts the fall the screen asked for, if it is a new one: a flight to the stop the camera is at, from `fromScale`
   * times its distance. It may come on the first frame (the stage mounted under the film's last moments, or after it).
   */
  const fallIntoStop = (places: ChainPlaces, size: ViewSize) => {
    const fall = control.fallIn;
    if (fall === undefined || fall === null || fall.id === fallSeen) return;
    fallSeen = fall.id;
    if (control.reducedMotion) return;
    const stop = chainOf(control.target, places, size);
    flight = {
      plan: planFlight({
        fromDistance: stop.stopDistance * fall.fromScale,
        toDistance: stop.stopDistance,
        peakDistance: null,
        launchFocus: stop.chain[0]!.point,
        fromChain: stop.chain,
        toChain: stop.chain,
        touchesGround: false,
        again: fall.again,
      }),
      elapsed: null,
      from: control.target,
      fall: true,
    };
  };

  /**
   * The fall into a black hole let go of the camera and the target is as it was (Back, before the plunge): a flight from where the
   * fall left it to the stop it holds, as quick as a place flown to before, with no flight line.
   */
  const backToStop = (places: ChainPlaces, size: ViewSize) => {
    if (station === null) return;
    const stop = chainOf(control.target, places, size);
    flight = {
      plan: planFlight({
        fromDistance: station.distance,
        toDistance: stop.stopDistance,
        peakDistance: null,
        launchFocus: station.focus,
        fromChain: stop.chain,
        toChain: stop.chain,
        touchesGround: false,
        again: true,
      }),
      elapsed: null,
      from: control.target,
      fall: true,
    };
  };

  /**
   * Makes the supercluster layer from the groups the screen has now, in `space` (attach, and again whenever the groups change:
   * a cluster that formed is a new field, one that did not is kept).
   */
  const syncGroups = (space: BuiltSpace) => {
    groupsDrawn = control.placeGroups ?? null;
    groupLayer.attach(space, groupsDrawn === null ? [] : specsOf(groupsDrawn.index, groupsDrawn.placement));
  };
  const centreInView = new THREE.Vector3();
  /** A group's centre on the ground on screen, with its nominal radius there; null when it is behind the camera. */
  const discOnScreen = (
    space: BuiltSpace,
    id: string,
    spot: { readonly x: number; readonly z: number; readonly radius: number },
    size: ViewSize,
  ): GroupOnScreen | null => {
    const disc = projectDisc(centreInView.set(spot.x, 0, spot.z), spot.radius, space.camera, size);
    return disc === null ? null : { id, ...disc };
  };
  /**
   * The groups' centres on screen while a group stop is in play (the camera is at the web, a supercluster or a cluster, or a
   * flight leaves one of them): every supercluster while the web or a supercluster is, and the clusters of the supercluster
   * in view while a supercluster or a cluster is. The screen draws named buttons there; nothing is raycast.
   */
  const groupsOnScreen = (space: BuiltSpace, size: ViewSize): GroupsOnScreen | null => {
    const groups = control.placeGroups;
    const stops = [control.target.stop, flight?.from.stop ?? null];
    if (groups === null || groups === undefined || !stops.some(showsGroups)) return null;
    const { placement, index } = groups;
    const wide = stops.some((stop) => stop === 'web' || stop === 'supercluster');
    const near = stops.some((stop) => stop === 'supercluster' || stop === 'cluster');
    const inside = superclusterAt(index, control.target, groups.inView);
    const found = (ids: Iterable<string>, spots: ReadonlyMap<string, { x: number; z: number; radius: number }>) => {
      const result: GroupOnScreen[] = [];
      for (const id of ids) {
        const spot = spots.get(id);
        const at = spot === undefined ? null : discOnScreen(space, id, spot, size);
        if (at !== null) result.push(at);
      }
      return result;
    };
    return {
      superclusters: wide
        ? found(
            index.read.superclusters.map((group) => group.id),
            placement.superclusters,
          )
        : [],
      clusters: near ? found(index.clustersIn.get(inside) ?? [], placement.clusters) : [],
    };
  };

  return {
    attach(space) {
      attachedTo = space;
      formerDrawn = null;
      // The stage draws the rooms' stations itself, flat over the canvas (`station-layer.tsx`); the scene's own are not.
      space.showStations(false);
      closeUp.attach(space);
      skyBend.attach(space);
      webLayer.attach(space, control.web === true);
      syncGroups(space);
      galaxiesDrawn = control.galaxyWorlds ?? null;
      galaxyLayer.attach(space, galaxiesDrawn);
      // Built now, where play is offered, so its shader is linked with the scene's and never mid-flight.
      if (control.motes !== null && control.motes !== undefined) motesLayer.attach(space);
    },
    drawScene(renderer, space, size) {
      const { stop, systemId, planetId } = control.target;
      // The galaxies are posed with the camera of this very frame; their black holes' lenses bend the sky with the rest.
      galaxyFrame.size = size;
      // Inside the black hole something opaque covers the galaxy: its time and camera go on (`pose`), but nothing of it is drawn.
      if (fallCovered) return;
      const extra = galaxyLayer.draw(space, galaxyFrame);
      skyBend.draw(renderer, space, {
        extra,
        target: { stop, systemId, planetId },
        size,
        dt: lastDt,
        reducedMotion: control.reducedMotion,
        globe: closeUp.onScreen(),
        // A place held back for a birth bends nothing until it shows (`birth/`).
        ...(control.birth ? { shown: control.birth.shown } : {}),
      });
    },
    pose(t, space, size) {
      /** Since the last frame: a flight keeps to the clock, as it always has; easing steps at most 0.1 s. */
      const elapsed = lastT === null ? 0 : Math.max(0, t - lastT);
      const dt = Math.min(elapsed, 0.1);
      lastT = t;
      lastDt = dt;
      const places = placesOf(space);
      // A tap during a flight skips to its end (the prototype's `skip`): the camera is where it was going.
      if (control.skips !== skipsSeen) {
        skipsSeen = control.skips;
        flight = null;
      }
      // A new flight leaves from where the camera stands and looks, a pinch's zoom included, and carries it from there.
      if (retarget(places, size, pinchedLastFrame || control.zoom !== null)) zoom = 1;
      fallIntoStop(places, size);
      // The fall into a black hole holds the camera at the heart while it runs. When it lets go with the target as it was (Back
      // before the plunge) the camera flies back to the stop; when the target changed (the way out) `retarget` made that flight.
      const hold = fallNow(t);
      const wasHeld = fallHeld;
      fallHeld = hold !== null;
      if (wasHeld && hold === null && flight === null && !control.reducedMotion) backToStop(places, size);
      fallCovered = hold?.covered === true;
      fallSnapshot = hold?.snapshot === true;
      pinchedLastFrame = control.zoom !== null;
      const towardPoint = control.zoom === null ? null : aimOf(control.zoom.toward, places, size);
      if (flight !== null || control.reducedMotion) {
        zoom = 1;
        aim = 0;
        catchingUp = flight !== null && control.zoom !== null;
      } else if (control.zoom !== null && catchingUp) {
        zoom += (control.zoom.scale - zoom) * Math.min(1, dt * CATCH_UP_RATE);
        catchingUp = Math.abs(zoom / control.zoom.scale - 1) > CAUGHT_UP;
      } else if (control.zoom !== null) zoom = control.zoom.scale;
      else {
        catchingUp = false;
        zoom = 1 + (zoom - 1) * Math.exp(-dt * ZOOM_RELAX_RATE);
      }
      if (flight === null && !control.reducedMotion && towardPoint !== null) {
        aimPoint = towardPoint;
        aim = smooth(1, AIMED_AT_ZOOM, zoom);
      } else aim *= Math.exp(-dt * ZOOM_RELAX_RATE);
      // Once the aim is back on its stop, the point it turned toward is forgotten, so the next pinch starts afresh.
      if (aim < AIM_FORGOTTEN) {
        aim = 0;
        aimPoint = null;
      }
      const target = chainOf(control.target, places, size);
      let focus: Vec3;
      let distance: number;
      let q = 1;
      /** Where the flight under way left from, and that place's chain; both null at rest. */
      const leaving = flight?.from ?? null;
      let from: PlacedChain | null = null;
      if (flight !== null) {
        hurry += ((control.zoom === null ? 1 : PINCH_HURRY) - hurry) * Math.min(1, dt * HURRY_RATE);
        flight.elapsed = flight.elapsed === null ? 0 : flight.elapsed + elapsed * hurry;
        from = chainOf(flight.from, places, size);
        const frame = flightAt(flight.plan, flight.elapsed, from.chain, target.chain);
        focus = frame.focus;
        distance = frame.distance;
        q = frame.q;
        // A flight that lands rests where it landed: if the stop's own distance changed on the way (a short phone's chips
        // are measured once the view has changed), the rest eases the rest of the way, never in one frame.
        const moved = Math.abs(flight.plan.toDistance - target.stopDistance) > ROOM_MOVED * target.stopDistance;
        restDistance = frame.done && moved ? frame.distance : null;
        if (frame.done) flight = null;
      } else {
        hurry = 1;
        // A change of the stop's own distance while the camera rests there is eased; arriving by a skip or a cut, or on the
        // first frame, it stands at the stop at once, and so does the globe's lift below.
        cutToStop = control.reducedMotion || restDistance === null;
        restDistance =
          restDistance === null || cutToStop
            ? target.stopDistance
            : restDistance + (target.stopDistance - restDistance) * Math.min(1, dt * ROOM_EASE_RATE);
        // At rest the camera looks at the place itself: on the ground too, the planet's centre, from nearer.
        distance = Math.max(restDistance * zoom * (control.dolly ?? 1), (target.planetRadius ?? 0) * NEAREST_RADII);
        const here = target.chain[0]!.point;
        focus =
          aim > 0 && aimPoint !== null
            ? [
                here[0] + (aimPoint[0] - here[0]) * aim,
                here[1] + (aimPoint[1] - here[1]) * aim,
                here[2] + (aimPoint[2] - here[2]) * aim,
              ]
            : here;
      }
      // The moment of promotion, where the camera rests at the galaxy's stop: its camera runs from the stop of the star the galaxy
      // was out to this one, where the person is; it is the moment's until the galaxy is there.
      const forming = momentNow(t);
      const momentCamera = forming !== null && !forming.done;
      if (momentCamera) {
        distance = Math.exp(
          lerp(Math.log(formerStarDistance(size)), Math.log(target.stopDistance), clamp01(forming.camera)),
        );
        focus = target.chain[0]!.point;
        zoom = 1;
        aim = 0;
        // A step in one go (the first frame, a skip) is a cut: it must not read as speed.
        if (momentCut) lastDistance = null;
      }
      if (hold !== null && control.galaxyFall !== null && control.galaxyFall !== undefined) {
        distance = hold.distance;
        focus = target.chain[0]!.point;
        zoom = 1;
        aim = 0;
        const id = control.galaxyFall.systemId;
        if (!wasHeld) fallBase = turnedByFalls.get(id) ?? 0;
        turnedByFalls.set(id, fallBase + hold.turn);
      }
      station = { ids: target.ids, focus, distance };
      // The edges of the sky close in as the camera's distance changes fast: only in a flight (or the moment's), never under reduced motion.
      const rate = lastDistance === null || dt === 0 ? 0 : Math.abs(Math.log(distance / lastDistance)) / dt;
      lastDistance = distance;
      const wanted = (flight !== null || momentCamera) && !control.reducedMotion ? Math.min(1, rate * THRUST_GAIN) : 0;
      thrust += (wanted - thrust) * Math.min(1, dt * THRUST_RATE);
      if (thrust < THRUST_GONE && wanted === 0) thrust = 0;
      // The pale veil peaks halfway down to the ground, or up from it to the same planet's globe (the prototype's land and
      // launch); a hop between regions, or a climb from the ground straight to a star, has none.
      const landing = leaving !== null && leaving.stop !== 'ground' && control.target.stop === 'ground';
      const launching =
        leaving?.stop === 'ground' && control.target.stop === 'planet' && leaving.planetId === control.target.planetId;
      entry =
        flight !== null && (landing || launching) ? ENTRY_PEAK * Math.sin(Math.PI * Math.min(1, Math.max(0, q))) : 0;

      // The planet and star the camera is at, or the ones a flight still under way is leaving.
      const planetId = control.target.planetId ?? flight?.from.planetId ?? null;
      const systemId = control.target.systemId ?? flight?.from.systemId ?? null;
      // A topic of a galaxy is one of its stars, drawn by the galaxy layer: it has no globe, and the scene's planet of that
      // topic is not drawn.
      const planetOf = control.target.planetId === null ? flight?.from.systemId : control.target.systemId;
      const galaxies = galaxiesOf();
      const inGalaxy = planetOf !== undefined && planetOf !== null && galaxies?.has(planetOf) === true;
      const planet = planetId === null || inGalaxy ? undefined : bodyAt(space, planetId, planetPosition);
      const sun = systemId === null ? undefined : space.script.sun(systemId);
      // The chain that holds the planet: the one flown to or, flying out of a planet, the one being left.
      const planetChain =
        target.planetRadius !== null ? target.chain : from !== null && from.planetRadius !== null ? from.chain : null;
      viewDirection(
        { stop: control.target.stop, turnX: control.turn.x, planet: planet?.position, sun, planetChain, distance },
        direction,
      );
      // Falling from a planet to its ground the lens lengthens, so the land is seen nearly from above.
      const groundDistance = planet === undefined ? null : planetDistances(planet.radius, size).ground;
      const fov = fieldOfView(planetChain, groundDistance, distance);
      const focal = focalOf(size, fov);
      // On a short phone the globe at its stop may be raised as well as held smaller (`globeHold`), eased as the distance is.
      const wantLift =
        control.target.stop === 'planet' && !inGalaxy
          ? STOPS.planet.heldAt * size.height - globeHold(size, control.globeRoom ?? null).centreY
          : 0;
      lift = cutToStop ? wantLift : lift + (wantLift - lift) * Math.min(1, dt * ROOM_EASE_RATE);
      cutToStop = false;
      const camera = placeCamera(
        {
          focus,
          direction,
          distance,
          lean: control.lean,
          held:
            (momentCamera
              ? heldOffset('star', 'galaxy', forming.camera, size.height)
              : heldOffset(leaving?.stop ?? null, control.target.stop, q, size.height)) + lift,
          fov,
          focal,
        },
        cameraPosition,
      );

      // With a web stop, how much of the web and of the stars' bodies is drawn follows the camera's distance (`web/web-look.ts`).
      const universe =
        control.web === true || seesUniverse(control.target.stop) || seesUniverse(leaving?.stop ?? null)
          ? chainOf(UNIVERSE_TARGET, places, size)
          : null;
      const webRest = control.web === true && universe !== null ? chainOf(WEB_TARGET, places, size).stopDistance : null;
      const look =
        universe === null || webRest === null
          ? null
          : webLookAt(distance / universe.stopDistance, webRest / universe.stopDistance);
      // The whole universe is placed on screen when the camera is at it or past it, or a flight leaves one of them, and
      // while any of the web is drawn.
      if (
        universe !== null &&
        (seesUniverse(control.target.stop) || seesUniverse(leaving?.stop ?? null) || (look !== null && look.web > 0))
      )
        sighting = {
          point: universe.chain[0]!.point,
          restDistance: webRest ?? universe.stopDistance,
          universeRest: universe.stopDistance,
          distance,
          focal,
          reach:
            look === null
              ? (control.wholeReach ?? Math.max(control.universeFocus.halfWidth, control.universeFocus.halfDepth))
              : webRadiusOf(places),
          look,
        };
      else sighting = null;

      // The globe: drawn over the painted planet once it is big enough to read, nearer the ground lit less and less.
      const world = planet === undefined ? null : worldPlanet();
      if (planet !== undefined && world?.planetId === planetId)
        closeUp.show(space, { t, dt, world, planet, sun, cameraPosition, focal, size });
      else closeUp.hide(space);
      // The person's own ship is drawn over the scene; the scene's parked rocket stays out of the way.
      space.script.shipScale(0);

      // A star or anything below it shows its own system alone once the camera has nearly arrived, and keeps it alone
      // for the first part of a flight away, so the other systems come in as the camera climbs and not at once. A
      // pinch out from a star keeps it alone too, as the prototype's does: the other stars come with the flight it asks
      // for. (They once came in at a fixed zoom, and a finger shaking about that zoom made the sky flicker.)
      // In a galaxy the cluster's other stars are drawn, stepped back (`dimSystems` below), as the owner kept them (#935).
      const inGalaxyPlace = (place: VoyageTarget | undefined): boolean =>
        place?.systemId !== undefined &&
        place.systemId !== null &&
        galaxies?.has(place.systemId) === true &&
        (place.stop === 'galaxy' || place.stop === 'star' || place.stop === 'planet');
      const keptAlone =
        leaving !== null && leaving.stop !== 'universe' && !inGalaxyPlace(leaving) && q < 0.4 ? leaving.systemId : null;
      const alone = inGalaxyPlace(control.target)
        ? null
        : control.target.stop !== 'universe' && q > 0.6
          ? control.target.systemId
          : keptAlone;
      space.showOnly(alone);
      // With a web stop the bodies of your stars shrink away as the camera climbs to the web, which is drawn in their place.
      const bodies = look === null ? 1 : look.bodies;
      if (bodies < 1 || bodiesShrunk) {
        drawBodies(space, bodies);
        bodiesShrunk = bodies < 1;
      }
      // A galaxy's own system is not drawn by the scene: the layer draws the galaxy where it stood.
      for (const world of control.galaxyWorlds?.worlds ?? []) space.grow(world.systemId, 0);
      // The star the galaxy was is built while its moment plays, and freed once it is over (or the run is taken away).
      const wantedFormer =
        momentRun !== null && momentRun === control.galaxyMoment && momentFinished !== momentRun
          ? momentRun.systemId
          : null;
      if (control.galaxyWorlds !== galaxiesDrawn) {
        galaxiesDrawn = control.galaxyWorlds ?? null;
        galaxyLayer.attach(space, galaxiesDrawn, wantedFormer);
        formerDrawn = wantedFormer;
      } else if (wantedFormer !== formerDrawn) {
        if (wantedFormer === null && formerDrawn !== null) galaxyLayer.endMoment(formerDrawn);
        else {
          galaxyLayer.attach(space, galaxiesDrawn, wantedFormer);
          formerWarm = true;
        }
        formerDrawn = wantedFormer;
      }
      const here = [control.target, flight?.from].find(
        (candidate) => candidate !== undefined && (candidate.stop === 'star' || candidate.stop === 'planet'),
      );
      galaxyFrame.t = t;
      galaxyFrame.motion = !control.reducedMotion;
      galaxyFrame.focusDistance = distance;
      galaxyFrame.share = bodies;
      galaxyFrame.inside = inGalaxyPlace(control.target) || inGalaxyPlace(flight?.from);
      galaxyFrame.moment =
        forming === null || momentRun === null ? null : { systemId: momentRun.systemId, state: forming };
      space.dimSystems(
        galaxyFrame.inside
          ? lerp(1, neighboursShare(distance, galaxyDistances(SCALE_A, size)), forming === null ? 1 : forming.look.dim)
          : 1,
      );
      galaxyFrame.near =
        here?.systemId !== undefined &&
        here.systemId !== null &&
        here.planetId !== null &&
        galaxies?.has(here.systemId) === true
          ? { systemId: here.systemId, topicId: here.planetId, facetId: here.regionId }
          : null;
      /** Where "You are here" glows, for an account with groups: the supercluster in view, not the middle of the frame. */
      const glowOffsetOf = (): { glowOffset?: Vec3 } => {
        const groups = control.placeGroups;
        if (groups === null || groups === undefined || universe === null) return {};
        const home = groups.placement.superclusters.get(superclusterOfGroup(groups.index, groups.inView).id);
        if (home === undefined) return {};
        const centre = universe.chain[0]!.point;
        return { glowOffset: [home.x - centre[0], 0, home.z - centre[2]] };
      };
      if (look !== null && universe !== null)
        webLayer.show({
          space,
          centre: universe.chain[0]!.point,
          radius: webRadiusOf(places),
          ...glowOffsetOf(),
          share: look.web,
          radiusPx: (webRadiusOf(places) * focal) / Math.max(distance, 1e-6),
          cameraRadii: distance / webRadiusOf(places),
          time: t,
          reducedMotion: control.reducedMotion,
        });
      else webLayer.hide();
      if (control.placeGroups !== groupsDrawn) syncGroups(space);
      const groups = control.placeGroups ?? null;
      /** How much the stars of a cluster are lit as they stand, on a phone at its stop (`starsLitShare`); 0 anywhere else. */
      let starsLit = 0;
      if (groups === null) groupLayer.hide();
      else {
        // The supercluster you are in is whole, the others dim; all of it thins out as the camera comes down to a star.
        const inside = superclusterAt(groups.index, control.target, groups.inView);
        const clusterAt = clusterStopDistance(size);
        // The cluster the camera is at, coming to or leaving opens by how near the camera is: its scenery comes in and the
        // clump over its stars fades. A flight out of a cluster has its target set at once, so the cluster it leaves is
        // asked too, and the more open of the two is drawn: it closes as the camera climbs, as it opened coming in.
        const cameraAt = vec(cameraPosition);
        const openOf = (place: VoyageTarget | undefined) => {
          const cluster = place === undefined ? undefined : clusterAtTarget(groups.index, groups.placement, place);
          if (cluster === undefined) return undefined;
          const away = Math.hypot(
            cameraAt[0] - cluster.centre[0],
            cameraAt[1] - cluster.centre[1],
            cameraAt[2] - cluster.centre[2],
          );
          return { superclusterId: cluster.superclusterId, slot: cluster.slot, openness: openness(away, clusterAt) };
        };
        const open = [openOf(control.target), openOf(flight?.from)]
          .filter((candidate) => candidate !== undefined)
          .sort((a, b) => b.openness - a.openness)[0];
        groupLayer.show({
          space,
          cameraAt,
          stateOf: (id): GroupState => (id === inside ? 'full' : 'dim'),
          keep: smooth(GROUP_GONE_AT * clusterAt, GROUP_WHOLE_AT * clusterAt, distance),
          // A phone stands farther from a supercluster, in its radii, than a desktop does: the layer measures in that.
          stopRadii: superclusterStopDistance(size) / SUPERCLUSTER_RADIUS,
          // A wide screen draws a supercluster larger at its stop than the mock's phone: the layer draws it denser.
          stopScale: stopScaleOf((SUPERCLUSTER_RADIUS * focalOf(size)) / superclusterStopDistance(size)),
          // The superclusters are seen at the web stop, each its shape, and thin out only past it.
          ...(webRest === null ? {} : { webRadii: webRest / SUPERCLUSTER_RADIUS }),
          ...(open === undefined ? {} : { open }),
          scenery: sceneryShare(size.width),
        });
        starsLit = (open?.openness ?? 0) * starsLitShare(size.width);
      }
      // A new star or planet held back for its birth in the sky, growing in, or being born (`birth/`): after `showOnly`,
      // which sets what is drawn afresh.
      const birth = control.birth?.frame(performance.now()) ?? null;
      if (birth !== null) {
        const far = new Set<string>();
        for (const [id, scale] of birth.grow) if (space.grow(id, scale) === 'far' && scale < 1) far.add(id);
        control.birth?.placeFar(far);
      }
      coreWanted = birth?.core ?? null;
      // Stations and forming dust stand clear of the suns and of each other, in the frame the camera is posed for. Past
      // the rim, as the friends' field comes in, they ease back to where they were built: pushed apart there, a cloud
      // would leave your universe's bubble.
      const pastRim =
        sighting === null ? 0 : smooth(FIELD_GONE_AT, FIELD_FULL_AT, sighting.distance / sighting.universeRest);
      // A sun a finger drags, and the planets trailing it (`play/`): moved before the stations stand clear of them.
      if (control.starPlay !== null && control.starPlay !== undefined) space.setCamera(camera);
      starPlayScene.apply(space, size, control.starPlay ?? null);
      standApart.apply(space, camera, size, 1 - pastRim);
      // The place a finger is on is lit softly, easing in and out; the scene is told each share every frame, so a scene built
      // again keeps it.
      // A star or planet of a galaxy is the galaxy layer's own, so it is lit there.
      for (const id of stepLights(lights, control.lit ?? null, dt, control.reducedMotion)) {
        space.light(id, 0);
        galaxyLayer.light(id, 0);
      }
      for (const [id, share] of lights) {
        space.light(id, share);
        galaxyLayer.light(id, share);
      }
      // On a phone at a cluster's stop the stars stand out of their scenery: every star is lit a little, and a touch lights one more.
      if (starsLit > 0 || starsLitDrawn > 0)
        for (const id of space.places.ids) space.light(id, Math.max(starsLit, lights.get(id) ?? 0));
      starsLitDrawn = starsLit;
      // The dust motes among your stars, which a held finger stirs (`play/`), round the place in view.
      const motes = control.motes ?? null;
      if (motes !== null && placeMotes(places, size)) {
        const [mx, my, mz] = motesFrame.centre;
        motesFrame.share = motesShare(cameraPosition.distanceTo(motesCentre.set(mx, my, mz)), motesFrame.stopDistance);
        motesFrame.stir = motes.stir;
        motesFrame.reducedMotion = control.reducedMotion;
        motesFrame.dt = dt;
        motesLayer.show(space, size, motesFrame);
      } else motesLayer.show(space, size, null);
      // The stars of the sky are wrapped round the camera and streak as it moves fast: each frame they are told where it is.
      starBoxes.drive(space, {
        camera: vec(cameraPosition),
        focus,
        distance,
        flying: flight !== null || momentCamera || hold?.flying === true,
        dt: momentCut ? 0 : dt,
        size,
        reducedMotion: control.reducedMotion,
        universe: control.universeFocus,
      });
      return camera;
    },
    render(renderer, size) {
      if (attachedTo !== null && compiledFor !== attachedTo) {
        compiledFor = attachedTo;
        closeUp.compile(renderer, attachedTo);
        webLayer.compile(renderer, attachedTo);
        groupLayer.compile(renderer, attachedTo);
        galaxyLayer.compile(renderer, attachedTo);
        motesLayer.compile(renderer, attachedTo);
      }
      // The star the galaxy was is new to the scene: its programs are linked now, not in the middle of the moment.
      if (formerWarm && attachedTo !== null) {
        formerWarm = false;
        galaxyLayer.compile(renderer, attachedTo);
      }
      // The frame the galaxy was just drawn in, for the fall's smear: copied in this very task, before the browser shows it,
      // so the canvas needs no drawing buffer kept (which would slow every frame of the Universe).
      if (fallSnapshot && typeof HTMLCanvasElement !== 'undefined' && renderer.domElement instanceof HTMLCanvasElement)
        control.galaxyFall?.snapshot(renderer.domElement);
      const programs = renderer.info.programs?.length ?? 0;
      const universe = attachedTo === null ? null : universeOnScreen(attachedTo, size);
      const space = attachedTo;
      const groupsSeen = space === null ? null : groupsOnScreen(space, size);
      if (space !== null) placeCore(space, size);
      const heart = control.target.stop === 'galaxy' ? galaxyLayer.heart(control.target.systemId) : null;
      control.galaxyFall?.drawn(lastT ?? 0, heart);
      const ship =
        control.afterFrame?.({
          dt: lastDt,
          flying: flight !== null,
          falling: flight?.fall === true,
          globe: closeUp.onScreen(),
          sun: space === null ? null : sunOnScreen(space, size),
          universe,
          groups: groupsSeen,
          heart,
          size,
          programs,
          thrust,
          entry,
          ...(space === null ? {} : { regionAt: (x, y) => closeUp.regionAt(space, size, worldPlanet(), x, y) }),
        }) ?? null;
      // Too faint to see: the same threshold as `HIDDEN_ALPHA` in `ship-layer.ts`, which the layer also checks.
      if (ship === null || ship.alpha <= 0.02) return;
      // The ship sits over the scene in screen space, so it is drawn last on top of what is there.
      shipLayer.resize(size.width, size.height);
      shipLayer.draw(ship, lastT ?? 0);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.clearDepth();
        renderer.render(shipLayer.scene, shipLayer.camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    anchors: (space, size) => [...closeUp.anchors(space, size, worldPlanet()), ...galaxyLayer.anchors()],
    dispose() {
      closeUp.dispose();
      shipLayer.dispose();
      skyBend.dispose();
      webLayer.dispose();
      groupLayer.dispose();
      motesLayer.dispose();
      galaxyLayer.dispose();
    },
  };
}
