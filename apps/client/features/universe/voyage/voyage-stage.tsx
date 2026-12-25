/**
 * The trial's stage: what the Universe screen draws, instead of the map's own stage, when this device tries the new look.
 * It lays the universe out as the map does, works out where the person is (`targetOf`) and which planet is drawn as one
 * world (`usePlanetSurface`), hands both to the controller, and puts the named buttons over the canvas. The camera, the
 * globe and the ship are the driver's (`voyage-driver.ts`); the gestures are the controller's.
 */
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import { useIsFocused } from 'expo-router';
import Svg from 'react-native-svg';
import type { AccountScope, CollectionLandmark } from '@knowscroll/client-core';
import { chartWorld } from '@knowscroll/scene-core';
import { space, spacing, target } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { useFlightRecorder, useFrameTimeRecorder, useGestureRecorder } from '../frame-rate/frame-rate-readout';
import { paletteOf } from '../planet/planet-palette';
import { planPlanet } from '../planet/planet-plan';
import { useGlobeWorld } from '../planet/use-planet-world';
import { LandmarkMark } from '../collection/landmark-mark';
import {
  BodyTarget,
  GROUND_LABEL,
  groundLabelWidth,
  HERE_DOT_ROOM,
  KIND_PHRASE,
  LABEL_HEIGHT,
  labelWidth,
  MapLabel,
  type SceneProps,
} from '../scene-parts';
import { layOutUniverse, looksById, looksOfState } from '../space/space-model';
import type { SpaceAnchor, SpaceFailure } from '../space/space-surface';
import { CROWDED_TARGET } from '../space/separate-targets';
import { Unavailable } from '../space/space-stage';
import { SpaceView, type SpaceOverlayInfo } from '../space/space-view';
import { INITIAL_FRAME } from '../universe-camera';
import { placeLabels, type LabelRequest, type UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import { calmNames } from './calm-names';
import { strongNameHalo } from './groups/cluster-phone';
import { NameFadeIn, type FadedNames } from './name-fade';
import { GroupNames } from './groups/group-names';
import {
  clusterOfStar,
  groupForRail,
  groupInView,
  nameOfGroup,
  ownGalaxies,
  superclusterOfGroup,
  systemOfPlace,
} from './groups/group-view';
import { usePlaceGroups } from './groups/use-place-groups';
import { galaxyAnchorNamed, galaxyWorldsOf, type GalaxyWorldData } from './galaxy/galaxy-data';
import { HeartMark } from './galaxy/galaxy-heart';
import { galaxyAtHeart, GalaxyFallDoorContext, heartPressable, useFallDoorState } from './galaxy/galaxy-fall-door';
import { GalaxyFallStageOnDemand } from './galaxy/load-galaxy-fall';
import { galaxyAtStop } from './galaxy/galaxy-moment-flow';
import { GalaxyMomentLayer } from './galaxy/galaxy-moment-stage';
import { STOPS, targetOf, type GalaxyAt, type GroupStop, type Stop, type VoyageTarget } from './ladder';
import { goToStop, onStage, placeTargets, railOf, type Box, type OuterSwitch } from './rail-stops';
import { LevelRail, railBoxes, railTargets } from './level-rail';
import { NOWHERE, type Stands } from './ground-home';
import { GROUND_SIZE, shipBoxOf } from './ship-ground';
import { KeyScopeContext } from './key-scope';
import { useSideInsets } from './use-side-insets';
import { useStageKeys } from './use-stage-keys';
import { createVoyageController, type VoyageController, type VoyageInputs } from './voyage-controller';
import { FallInContext } from './fall-in';
import { clampPan, type Point } from './outer/friend-field';
import { OuterField } from './outer/outer-field';
import { useOuterStopState, webStopOf, type OuterStop } from './outer/outer-stop';
import { WebHere } from './web/web-here';
import { BODIES_NAMED_FROM, BODIES_NAMED_FULL } from './web/web-look';
import type { OuterFriends } from './outer/use-outer-friends';
import type { GalaxyMomentRun, VoyageGalaxies, VoyageGroups, VoyagePlanet } from './voyage-control';
import { CommonSky, SearchSky, type SearchAnswer } from './search-sky';
import { ShipHandleContext } from './ship-handle';
import { NAME_LEAST, nameOpacity, smoothStep } from './screen-effects';
import { BirthCoreLayer } from './birth/birth-core-layer';
import type { BirthHolder } from './birth/birth-holder';
import { FLIGHT_LINE_TOP } from './label-bands';
import { DESKTOP_WIDTH, LABEL_BANDS, nameBands, safeStrips, StageRoomContext, type StageRoom } from './stage-room';
import { useBirthHold } from './birth/use-birth-hold';
import { SceneEffects, StageEffects, useScreenEffects, type ScreenEffects } from './screen-layers';
import { StationLayer } from './station-layer';
import { stationLookOf, stationSize, type StationLook } from './station-look';
import { labelPoints } from './world-texture';
import { landmarkPoints, type LandmarkPoint } from './landmark-points';

/** A planet with nothing earned on it. */
const NO_LANDMARKS: readonly CollectionLandmark[] = [];
const NO_PENNANTS: readonly LandmarkPoint[] = [];
const NO_GALAXY_WORLDS: readonly GalaxyWorldData[] = [];
/** A pennant on the ground stands this much larger than on a globe seen from orbit (the landed map's 1.3). */
const GROUND_PENNANT_SCALE = 1.3;

/** The light a name keeps when "What we have in common" is on and its system is not shared. */
const UNSHARED_NAME = { opacity: 0.4 } as const;

/** How far below a region's point its name sits, in points. */
const REGION_NAME_GAP = 14;
/** The "you are here" pill sits this far below its region's point, just under the ship standing there. */
const HERE_GAP = 6;
/** A region's name is a pill: its sides take this much more than plain text (`MapLabel`'s pill padding). */
const PILL_PADDING = 20;
/** A star's sun keeps names off its glow as well as its disc: this many of its radii. */
const SUN_CLEARANCE = 1.4;
/** A body's name sits this far below its edge, in points ... */
const BODY_NAME_GAP = 6;
/** ... counted from at least this radius, so a tiny body's name still clears its button. */
const MIN_BODY_RADIUS = 6;

/**
 * On the web a browser handles some touches itself unless told not to: two fingers zoom the page, a drag down pulls
 * to refresh. Every touch on the stage is the Universe's (turn, pinch one stop, fly the ship), so it takes them all.
 * `touchAction` is a web style React Native's types do not list; React Native Web passes it through.
 */
const WEB_TOUCH = Platform.OS === 'web' ? ({ touchAction: 'none' } as unknown as ViewStyle) : null;

/**
 * The Universe's new look, tried behind a device switch: one camera that flies along the ladder (ground, planet, star,
 * the whole universe), a planet drawn as one world from orbit to the ground, and a ship the person can drag and let go
 * over a place to go there. It draws the map's own three.js scene through `SpaceView`, with a camera driver of its own
 * (`voyage-driver.ts`), and keeps the map's contract: every place is a named 48 px button over the canvas, and browsing
 * writes nothing.
 */
export function VoyageStage({
  session,
  state,
  index,
  size,
  view,
  onDust,
  stations,
  onStation,
  onUnavailable,
  onRefused,
  visitor = false,
  play = false,
  landmarksByPlanet,
  search,
  desktop = false,
  outerStop,
  hasWeb = false,
  outerFriends,
  onFriend,
  onMap,
  momentScope,
}: SceneProps & {
  readonly view: UniverseView;
  readonly onUnavailable: (reason: SpaceFailure) => void;
  /** One planet's world could not be drawn: the screen shows that planet as the plain list of its regions. */
  readonly onRefused?: (planetId: string) => void;
  /** A friend's Universe: their planets are drawn with every continent in colour and no region named or tappable. */
  readonly visitor?: boolean;
  /**
   * The mock's play (`play/`: a sun dragged, a planet pulled, the dust stirred, the ship docking at a station) is
   * offered: your own Universe only. A friend's Universe and the gallery leave it out and behave as they did.
   */
  readonly play?: boolean;
  /** What the person has earned on each planet: its pennants stand on the globe. */
  readonly landmarksByPlanet?: ReadonlyMap<string, readonly CollectionLandmark[]>;
  /** Search is open: the sky dims, and the systems that hold a match keep their light and wear a ring. */
  readonly search?: SearchAnswer;
  /** The screen is on the product's desktop layout (not a width of this stage): the ship parks and leans as on a desktop. */
  readonly desktop?: boolean;
  /**
   * The outer stop's store, given only on the person's own signed-in Universe in the new look (the surface decides it once; a
   * friend's Universe and the gallery have none).
   */
  readonly outerStop?: OuterStop;
  /** Your own Universe has a web stop: the surface says so, as it has a star. Never given without `outerStop`. */
  readonly hasWeb?: boolean;
  /** Your friends, as the outer stop draws and lists them: read only while the person is at the stop. Never given to a friend's Universe. */
  readonly outerFriends?: OuterFriends;
  /** A tap on a friend's universe at the outer stop: where to go (the visit route). */
  readonly onFriend?: (handle: string) => void;
  /**
   * Opens the map of the whole planet: a tap on bare ground and the `M` key. Given only where a map can open (the ground
   * of a planet with a formed region, never a friend's); the stage offers it at the ground only.
   */
  readonly onMap?: () => void;
  /**
   * The person's own scope, given only on their own signed-in Universe in the new look (the surface decides it once; a friend's
   * Universe and the gallery have none): the moment a star becomes a galaxy reads and claims through it. Without it nothing of
   * the moment is read, claimed or played.
   */
  readonly momentScope?: AccountScope;
}) {
  const looks = looksOfState(state);
  // Your own Universe's superclusters and clusters (#871), when the screen has read them: placed on the ground by the layout
  // below, and the ladder's `supercluster` and `cluster` stops stand in place of the whole universe. A friend's Universe is
  // given none.
  const groupsHere = usePlaceGroups();
  const groups = visitor ? null : groupsHere;
  // No last place: it only parks the scene's own rocket, which the voyage never shows (its ship is the driver's). Every
  // flight records a new last place, and a new layout rebuilds the whole scene, freeing its shader programs to be
  // linked again mid-flight: a stall of a few hundred milliseconds on the first flight to each place.
  const space = useMemo(
    () =>
      layOutUniverse({
        index,
        looks: looksById(looks),
        stations: stations ?? [],
        dustCueIds: state.dust.cues.map((cue) => cue.id),
        lately: state.lately,
        lastPlaceId: undefined,
        ...(groups === null ? {} : { groups: groups.placement }),
      }),
    [index, looks, stations, state.dust.cues, state.lately, groups],
  );
  const planet = usePlanetSurface(session, state, index, view, visitor, landmarksByPlanet, onRefused);
  // What each room's station is drawn from, by room id. The scene's laid-out stations carry the accent, the sky and what is
  // live that `stations` holds, so the picture and the scene read one answer.
  const stationLooks = useMemo(
    () => new Map((space.definition.stations ?? []).map((station) => [station.id, stationLookOf(station)])),
    [space],
  );
  const recordFlight = useFlightRecorder();
  const recordGesture = useGestureRecorder();
  const [flying, setFlying] = useState(false);
  // Where a ship let go near a place is being drawn, said on the flight line before the flight itself (#1014); put away when it starts.
  const [caught, setCaught] = useState<string | null>(null);
  const tellFlying = useCallback((now: boolean) => {
    setFlying(now);
    if (now) setCaught(null);
  }, []);
  const outer = outerStop ?? null;
  const outerState = useOuterStopState(outer);
  const outerOn = outerState.on;
  const webOn = outerState.web;
  // The store is told whether the web stop is there (the surface says: the web is drawn, and the outer stop is measured from
  // it), and tells the header, the rail and Back; it is not told that a stage that goes has none.
  useEffect(() => outer?.allowWeb(hasWeb), [outer, hasWeb]);
  useEffect(() => () => outer?.allowWeb(false), [outer]);
  // Taken from the surface's render, and not read back from the store the effect above fills: the first frame of a mount has the
  // web stop, the rail's three dots and the web's distances.
  const webAllowed = webStopOf(outer, hasWeb);
  // Your own Universe has group stops while the read holds a star and a web stop is drawn: the store is told (Back reads it).
  const groupsOn = webAllowed && groups !== null;
  useEffect(() => outer?.allowGroups(groupsOn), [outer, groupsOn]);
  useEffect(() => () => outer?.allowGroups(false), [outer]);
  // The group in view: the one the person was last at while the read holds it, else the supercluster of the star they were
  // last at (the Universe keeps that as the last place), else of the newest star. Without groups, none: the universe stop.
  const lastSystemId = systemOfPlace(index.byId, state.lastPlace?.id);
  const inView: GroupStop | null =
    groupsOn && groups !== null ? groupInView(groups.groups, outerState.group, lastSystemId) : null;
  const friends = outerFriends?.friends;
  const width = size.width;
  const height = size.height;
  // The field's pan is held where the screen still shows friends: the clamp reads where the universe rests at the stop.
  const clampOuterPan = useCallback(
    (pan: Point) =>
      friends === undefined
        ? pan
        : clampPan(
            friends,
            { viewport: { width, height }, universe: { x: width / 2, y: height * STOPS.outer.heldAt, radiusPx: 0 } },
            pan,
          ),
    [friends, width, height],
  );
  // What the ship stands on at the ground: the controller says it, since the land under the ship changes between renders.
  const [stands, setStands] = useState<Stands>(NOWHERE);
  const fallIn = useContext(FallInContext);
  // Your own Universe in the new look answers a tap on the ship with its sheet and offers "Recentre" when it is loose.
  const shipHandle = useContext(ShipHandleContext);
  // What the edges of the sky, the veils and the shades read: told by the controller, written without a render.
  const effects = useScreenEffects();
  // Your galaxies (#928): the systems the groups read names as one, where this Universe draws groups (your own, 3D). At the heart
  // only while the view is that galaxy's own: a flag left set never moves a star.
  const galaxySet = groupsOn ? ownGalaxies(groups?.groups ?? null, visitor) : null;
  const heartOn =
    outerState.heart && galaxySet !== null && view.kind === 'system' && galaxySet.has(view.system.objectId);
  const galaxyAt = useMemo<GalaxyAt | null>(
    () => (galaxySet === null ? null : { galaxies: galaxySet, heart: heartOn }),
    [galaxySet, heartOn],
  );
  const here = targetOf(view, outerOn, webOn, inView, galaxyAt);
  // At a star or below, Back must land in the star's cluster: remember it as the person goes in (a star restored from memory
  // too). A star the read does not hold has none, so the cluster of the star before it is forgotten, not carried to it.
  const atGroupedStar = groupsOn && groups !== null && here.systemId !== null;
  const starCluster = atGroupedStar ? clusterOfStar(groups.groups, here.systemId) : undefined;
  const keptCluster = starCluster?.id ?? null;
  useEffect(() => {
    if (outer !== null && atGroupedStar)
      outer.keepGroup(keptCluster === null ? null : { level: 'cluster', id: keptCluster });
  }, [outer, atGroupedStar, keptCluster]);
  // What the camera, the driver and the buttons read of the groups; one object until the read or the group in view changes.
  const viewLevel = inView?.level;
  const viewId = inView?.id;
  const voyageGroups = useMemo<VoyageGroups | null>(
    () =>
      groups === null || viewLevel === undefined || viewId === undefined
        ? null
        : { index: groups.groups, placement: groups.placement, inView: { level: viewLevel, id: viewId } },
    [groups, viewLevel, viewId],
  );
  // The galaxies as drawn: kept the same object while nothing drawn of them changes, so the driver builds none again.
  const galaxyIds = useMemo(() => groups?.groups.read.galaxies.map((galaxy) => galaxy.systemId) ?? [], [groups]);
  const nextWorlds = useMemo<VoyageGalaxies | null>(
    () => (galaxySet === null ? null : galaxyWorldsOf(galaxyIds, space.definition.systems, index.regions, galaxySet)),
    [galaxySet, galaxyIds, space, index],
  );
  const galaxyWorlds = useKeptWorlds(nextWorlds);
  // A star's planets for the play, in the index's order: the outer ones trail further behind a dragged sun.
  const planetsOf = useCallback(
    (systemId: string) => index.planets.get(systemId)?.map((planet) => planet.objectId) ?? [],
    [index],
  );
  // Where the surface's header and bottom stack leave the stage free: names keep out of the rest, and on a short phone
  // the planet's globe is held small enough for its caption (`stage-room.ts`).
  const room = useContext(StageRoomContext);
  // New stars and planets are held back for the formation story's birth in the sky, in your own Universe with motion.
  const birth = useBirthHold(
    state.read,
    { stop: here.stop, systemId: here.systemId, groupId: here.groupId ?? null },
    !state.reducedMotion && !visitor,
    groupsOn && groups !== null ? groups.groups : null,
  );
  const inputs: VoyageInputs = {
    session,
    view,
    target: here,
    size,
    turn: { x: state.frame.x, y: state.frame.y },
    planet,
    siblings:
      (view.kind === 'planet' ? index.planets.get(view.planet.parentId) : undefined)?.map(
        (sibling) => sibling.objectId,
      ) ?? [],
    reducedMotion: state.reducedMotion,
    desktop,
    universeFocus: space.universeFocus,
    wholeReach: space.wholeReach,
    systemFocus: space.systemFocus,
    ...(onStation ? { onStation } : {}),
    // Play (Wave 4: a sun dragged, a planet pulled, the dust stirred, docking) is your own Universe's only.
    ...(play && !visitor ? { play: true, planetsOf } : {}),
    ...(onMap ? { onMap } : {}),
    ...(recordFlight ? { onFlight: recordFlight } : {}),
    ...(recordGesture ? { onGesture: recordGesture } : {}),
    onFlying: tellFlying,
    onCaught: setCaught,
    onMotion: effects.onMotion,
    onCut: effects.onCut,
    ...(outer === null ? {} : { outer, clampOuterPan }),
    ...(webAllowed ? { web: true } : {}),
    onStands: setStands,
    ...(fallIn ? { fallIn } : {}),
    ...(shipHandle
      ? { onShipTapped: shipHandle.onTapped, onShipLoose: shipHandle.onLoose, recentreRun: shipHandle.recentre }
      : {}),
    birth,
    globeRoom: room?.globeRoom ?? null,
    ...(groupsOn ? { placeGroups: voyageGroups } : {}),
    ...(galaxyWorlds === null ? {} : { galaxyWorlds }),
  };
  const [controller] = useState(() => createVoyageController(inputs));
  // The place a finger, a mouse or the keyboard is on: lit in the sky and its name brought forward. Cleared when a flight
  // starts, as the finger has done its work.
  const [lit, setLit] = useState<string | null>(null);
  // The region names already faded in during this visit to a planet: a name the placer drops and draws again is not faded again.
  const visitedPlanet = inputs.target.planetId;
  const [visit, setVisit] = useState<{ readonly planet: string | null; readonly names: FadedNames }>(() => ({
    planet: visitedPlanet,
    names: new Set<string>(),
  }));
  if (visit.planet !== visitedPlanet) setVisit({ planet: visitedPlanet, names: new Set<string>() });
  const fadedNames = visit.names;
  const litNow = useRef<string | null>(null);
  const light = useCallback(
    (id: string, on: boolean) => {
      const next = on ? id : litNow.current === id ? null : litNow.current;
      if (next === litNow.current) return;
      litNow.current = next;
      setLit(next);
      controller.setLit(next);
    },
    [controller],
  );
  useEffect(() => {
    if (!flying || litNow.current === null) return;
    litNow.current = null;
    setLit(null);
    controller.setLit(null);
  }, [flying, controller]);
  // Before `SpaceView`'s own effects: under reduced motion it redraws its one still frame there, and that frame must
  // already see where you are now.
  useLayoutEffect(() => controller.sync(inputs));
  useEffect(() => () => controller.dispose(), [controller]);
  const recordFrame = useFrameTimeRecorder();
  // The black hole of the galaxy the camera is at: its button stands where the last frame drew it, and a tap on it opens its card
  // and goes to the heart (the camera flies close).
  const heartAt = useSyncExternalStore(controller.subscribe, controller.heart);
  const openHeart = () => outer?.enterHeart();

  const systemId = inputs.target.systemId;
  const stop = inputs.target.stop;
  // The moment a star becomes a galaxy plays where the camera rests at that galaxy's stop: not at its heart, and once the camera has
  // stayed there (the layer waits for it, and never moves the camera).
  const momentOwn = momentScope !== undefined && outer !== null && groupsOn && !visitor;
  // The fall into a black hole (#983) is offered through the door the screen gives, on the same own-Universe terms as the moment, and
  // not while a moment is up: the two never run at once. While it runs, the rail and the hole's button are put away.
  const fallDoor = useContext(GalaxyFallDoorContext);
  const fallState = useFallDoorState(fallDoor);
  const fallAt = galaxyAtHeart({
    own: momentOwn,
    door: fallDoor,
    target: { stop, systemId, heart: heartOn },
    drawn: galaxyWorlds?.worlds ?? NO_GALAXY_WORLDS,
  });
  const [momentUp, setMomentUp] = useState(false);
  const onMomentRun = useCallback(
    (run: GalaxyMomentRun | null) => {
      controller.setGalaxyMoment(run);
      setMomentUp(run !== null);
    },
    [controller],
  );
  const momentAt = galaxyAtStop({
    own: momentOwn,
    target: { stop, systemId, heart: heartOn },
    drawn: galaxyWorlds?.worlds ?? [],
  });
  // In a galaxy the rail lists "Galaxy", and a star of one has no ground to land on.
  const inGalaxy =
    galaxyAt !== null &&
    systemId !== null &&
    galaxyAt.galaxies.has(systemId) &&
    (stop === 'galaxy' || stop === 'star' || stop === 'planet');
  const rail = useMemo(
    () =>
      railOf(stop, {
        otherUniverses: outer !== null,
        ground: !visitor && !inGalaxy,
        web: webAllowed,
        groups: groupsOn,
        galaxy: inGalaxy,
      }),
    [stop, outer, visitor, webAllowed, groupsOn, inGalaxy],
  );
  // The rail's switch: with groups, "Supercluster" and "Cluster" go to those of where the person is (the star in view, else
  // the group in view). Without, none, as the rail was.
  const railSwitch = useMemo<OuterSwitch | null>(() => {
    if (outer === null) return null;
    const base = { enter: outer.enter, leave: outer.leave, enterWeb: outer.enterWeb, leaveHeart: outer.leaveHeart };
    if (!groupsOn || groups === null || inView === null) return base;
    return {
      ...base,
      enterGroup: (level) => {
        const group = groupForRail(groups.groups, level, { systemId, group: inView });
        if (group !== null) outer.enterGroup(group);
      },
    };
  }, [outer, groupsOn, groups, inView, systemId]);
  // A notch or cutout at a side (landscape) takes that strip: the sky draws under it, but the rail, the names and the buttons
  // stand inside it.
  const insets = useSideInsets();
  const strips = useMemo(
    () => safeStrips(size, { left: insets.left, right: insets.right }),
    [size, insets.left, insets.right],
  );
  const railMarks = useMemo(
    () => [...railBoxes(rail, size, desktop, insets.right), ...strips],
    [rail, size, desktop, insets.right, strips],
  );
  const railHits = useMemo(
    () => [...railTargets(rail, size, desktop, insets.right), ...strips],
    [rail, size, desktop, insets.right, strips],
  );
  /** The place the camera is at: its name wins a crowded spot. */
  const focusId = inputs.target.regionId ?? inputs.target.planetId ?? inputs.target.systemId;
  /** On the ground, the opened region the ship stands on: its name is a "you are here" pill under the ship. */
  const hereId = stands.id;
  const hereAt = stands.at;
  // A new camera object makes `SpaceView` draw again: under reduced motion there is no loop, so every change of where
  // you are, of what you turned or of the planet's world must be one. `redraw` only changes the camera's identity when
  // any of those does; the driver does not read it.
  // The pennants are not in the planet's key (they do not repaint its texture) but a still frame must show a new one.
  const pennantsDrawn = planet?.landmarks.map((landmark) => `${landmark.key}:${landmark.tier}`).join(',') ?? '';
  // Past the rim it also changes with the field's pan and with the friends' count, for the same reason; and with each move
  // of the hand on the ship, each press of a ship key and each call home, which only the controller sees.
  const stillKey = useStillKey(controller, state.reducedMotion);
  const friendsKey = outer === null ? '' : `${String(friends?.length ?? 0)}:${outerFriends?.status ?? ''}`;
  // Under reduced motion the short phone's globe band, measured after a stop's still frame, needs a frame of its own.
  const roomKey =
    state.reducedMotion && room?.globeRoom ? `${String(room.globeRoom.top)},${String(room.globeRoom.bottom)}` : '';
  const redraw = `${roomKey}|${inputs.target.stop}|${inputs.target.groupId ?? ''}|${inputs.target.planetId ?? ''}|${inputs.target.regionId ?? ''}|${planet?.key ?? ''}|${pennantsDrawn}|${String(inputs.turn.x)},${String(inputs.turn.y)}|${stillKey}|${friendsKey}|${webAllowed ? 'web' : ''}`;
  const camera = useMemo(
    () => ({
      focus: (systemId === null ? undefined : space.systemFocus(systemId)) ?? space.universeFocus,
      frame: INITIAL_FRAME,
      redraw,
    }),
    [systemId, space, redraw],
  );
  // The ship and the gestures reach what this stop names, told as each frame is projected rather than after React has
  // shown it: a list a few frames old catches the ship where a place was, above all while the view leans.
  const planetHere = here.planetId;
  const heartHere = here.heart === true;
  const namedPlace = useMemo(
    () => ({ stop, systemId, planetId: planetHere, heart: heartHere }),
    [stop, systemId, planetHere, heartHere],
  );
  const shipAnchors = useCallback(
    (anchors: readonly SpaceAnchor[]) =>
      // Stars' bodies shrinking away toward the web are too small to be named, tapped or pulled at the ship.
      controller.setAnchors(
        controller.bodies() < BODIES_NAMED_FROM ? [] : anchors.filter(namedAt(namedPlace, galaxySet, birth)),
      ),
    [controller, namedPlace, galaxySet, birth],
  );
  const overlay = useCallback(
    (info: SpaceOverlayInfo) => {
      const own = ownAt(stop, systemId);
      // Only a star's stop draws its sun among the names; nearer, the sun fades away (`planet-close-up.ts`) and its
      // anchor, off screen and many times the screen's size, would keep every region's name off the globe.
      const sun =
        stop === 'star' ? info.anchors.find((anchor) => anchor.kind === 'system' && anchor.id === systemId) : undefined;
      const bodies = controller.bodies();
      const named = bodies < BODIES_NAMED_FROM ? [] : info.anchors.filter(namedAt(namedPlace, galaxySet, birth));
      return (
        <VoyageOverlay
          bodies={bodies}
          anchors={named}
          calm={calmNames(named, index, state.lately)}
          written={STOPS[stop].written}
          room={room}
          keepOff={[...railMarks, ...(sun?.visible === true ? [squareAround(sun, SUN_CLEARANCE)] : [])]}
          railHits={railHits}
          size={size}
          effects={effects}
          stop={stop}
          visitor={visitor}
          desktop={desktop}
          focusId={focusId}
          hereId={hereId}
          hereAt={hereAt}
          ground={stop === 'ground'}
          litId={lit}
          fadedNames={fadedNames}
          onLight={light}
          onPlace={(id) => void session.focus(id)}
          {...((stop === 'planet' && !visitor) ||
          (stop === 'ground' && ((planet?.labels.length ?? 0) > 0 || onMap !== undefined))
            ? { onBare: controller.tapBare }
            : {})}
          onStation={controller.dock}
          onDust={() => onDust?.()}
          stationLooks={stationLooks}
          reducedMotion={state.reducedMotion}
          landmarks={planet?.landmarks ?? NO_PENNANTS}
          pennantScale={stop === 'ground' ? GROUND_PENNANT_SCALE : 1}
          {...(search
            ? { search, stars: info.anchors.filter((anchor) => anchor.kind === 'system' && own(anchor)) }
            : {})}
        />
      );
    },
    [
      session,
      controller,
      onMap,
      onDust,
      stop,
      systemId,
      size,
      focusId,
      hereId,
      hereAt,
      search,
      planet,
      stationLooks,
      state.reducedMotion,
      state.lately,
      index,
      railMarks,
      railHits,
      desktop,
      visitor,
      effects,
      birth,
      room,
      namedPlace,
      galaxySet,
      lit,
      fadedNames,
      light,
    ],
  );

  const stage = useRef<ComponentRef<typeof View>>(null);
  // The button "You are here" goes with the web stop it stands in: the keyboard goes back to the stage, as when the ship's sheet closes.
  const focusStage = () => {
    if (Platform.OS !== 'web') return;
    requestAnimationFrame(() => (stage.current as unknown as HTMLElement | null)?.focus?.());
  };
  // The web's wheel: the camera follows it, and each whole step (one mouse notch) moves a stop (`wheel-steps.ts`).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = stage.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      controller.wheel(event.deltaY, event.deltaMode, event.ctrlKey);
    };
    // A mouse button down ends what the wheel or a pinch was still to move (a touch's start ends it in the controller).
    const down = () => controller.interrupt();
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('pointerdown', down);
    return () => {
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('pointerdown', down);
    };
  }, [controller]);
  // The Universe's keys work wherever the keyboard is on this screen, not only on the stage (`stage-keys.ts`). They are off
  // while another tab is in front and while a search, list, settings or map covers the sky.
  const inFront = useIsFocused();
  const keyScope = useContext(KeyScopeContext);
  useStageKeys(
    (name) => controller.key(name),
    inFront && (state.overlay === null || state.overlay === 'place'),
    () => (keyScope?.current ?? stage.current) as HTMLElement | null,
  );
  const measure = () => {
    const node = stage.current as unknown as {
      measureInWindow?: (callback: (x: number, y: number) => void) => void;
    } | null;
    node?.measureInWindow?.((x, y) => controller.setOrigin(x, y));
  };
  return (
    <View
      ref={stage}
      style={[StyleSheet.absoluteFill, WEB_TOUCH]}
      focusable
      onLayout={measure}
      {...controller.responder.panHandlers}
      testID="voyage-stage"
    >
      <SpaceView
        definition={space.definition}
        camera={camera}
        load={controller.load}
        overlay={overlay}
        fallback={(reason) => <Unavailable reason={reason} onUnavailable={onUnavailable} />}
        onAnchors={shipAnchors}
        {...(recordFrame ? { onFrameTime: recordFrame } : {})}
      />
      {birth !== null ? <BirthCoreLayer holder={birth} size={size} /> : null}
      {outer !== null && outerFriends !== undefined && onFriend !== undefined ? (
        <OuterField
          source={controller}
          friends={outerFriends.friends}
          status={outerFriends.status}
          onRetry={outerFriends.retry}
          onCross={onFriend}
          atStop={stop === 'outer'}
          viewport={size}
          reducedMotion={state.reducedMotion}
          keepOff={railMarks}
          webDrawn={webAllowed}
        />
      ) : null}
      {webAllowed && !groupsOn ? (
        <WebHere
          source={controller}
          atStop={stop === 'web'}
          viewport={size}
          keepOff={railHits}
          reducedMotion={state.reducedMotion}
          onHere={() => {
            outer?.leave();
            focusStage();
          }}
        />
      ) : null}
      {/* With groups, the web names each supercluster (the one you are in is "You are here") and a supercluster its clusters. */}
      {groupsOn && groups !== null && inView !== null && outer !== null ? (
        <GroupNames
          source={controller}
          stop={stop}
          flying={flying}
          viewport={size}
          keepOff={railHits}
          room={room}
          nameOf={(id) => nameOfGroup(groups.groups, id)}
          hereId={superclusterOfGroup(groups.groups, inView).id}
          onGroup={(id, level) => {
            outer.enterGroup({ level, id });
            focusStage();
          }}
          onPlaced={controller.setGroupShifts}
        />
      ) : null}
      {/* A galaxy's black hole: its button at the galaxy and the heart (its card is the surface's, at the heart). Nothing is raycast. */}
      {outer !== null &&
      galaxyAt !== null &&
      heartAt !== null &&
      heartPressable({
        atGalaxyStop: stop === 'galaxy',
        drawn: heartAt.visible,
        flying,
        fallRunning: fallState.running,
        momentUp,
      }) ? (
        <HeartMark heart={heartAt} onOpen={openHeart} />
      ) : null}
      {/* The moment a star becomes a galaxy: its caption and Skip chip, over the names and under the rail. Nothing without the scope. */}
      {momentScope !== undefined ? (
        <GalaxyMomentLayer
          scope={momentScope}
          own={momentOwn}
          at={momentAt}
          resting={!flying}
          blocked={!inFront || state.overlay !== null}
          worlds={galaxyWorlds?.worlds ?? NO_GALAXY_WORLDS}
          height={size.height}
          reducedMotion={state.reducedMotion}
          onRun={onMomentRun}
          onFocusBack={focusStage}
        />
      ) : null}
      {/* The fall into a black hole: its marks, its inside and its way out over the sky. Nothing without the door. */}
      {fallDoor !== null && momentScope !== undefined && outer !== null ? (
        <GalaxyFallStageOnDemand
          own={momentOwn}
          door={fallDoor}
          at={fallAt}
          resting={!flying}
          blocked={!inFront || state.overlay !== null}
          momentUp={momentUp}
          worlds={galaxyWorlds?.worlds ?? NO_GALAXY_WORLDS}
          size={size}
          desktop={desktop}
          reducedMotion={state.reducedMotion}
          lift={room?.floor ?? 0}
          onFocusBack={focusStage}
          onRun={controller.setGalaxyFall}
          onLeaveHeart={outer.leaveHeart}
        />
      ) : null}
      {/* Over the sky and the ship, under the rail and the flight line: the edges closing in, the veil over a cut. */}
      <StageEffects effects={effects} size={size} desktop={desktop} reducedMotion={state.reducedMotion} />
      {/* Under the flight's skip target: a tap anywhere during a flight skips it, the rail's included. */}
      {fallState.running ? null : (
        <LevelRail
          stops={rail}
          height={size.height}
          desktop={desktop}
          inset={insets.right}
          onGo={(to) => void goToStop(session, view, stop, to, railSwitch, galaxyAt)}
        />
      )}
      <FlightLine
        to={
          flying
            ? destinationOf(
                view,
                visitor,
                outerOn,
                webOn,
                webAllowed,
                groups === null || inView === null ? null : (nameOfGroup(groups.groups, inView.id) ?? null),
              )
            : caught
        }
        skippable={flying}
        size={size}
        reducedMotion={state.reducedMotion}
        onSkip={controller.skip}
      />
    </View>
  );
}

/**
 * The anchors of the star you are at, and dust: below the whole universe only that star is drawn, and the other stars'
 * bodies are hidden, but their anchors are still reported (a hidden parent leaves a child's own `visible` set).
 */
const ownAt =
  (stop: Stop, systemId: string | null) =>
  (anchor: SpaceAnchor): boolean =>
    atWholeUniverse(stop) || anchor.kind === 'dust' || anchor.systemId === systemId;

/**
 * The stops where every star of the sky is drawn and the person is not at one: the whole universe, and (#871) the cluster
 * and the supercluster that take its place for an account with groups. Search rings every star there, and a cluster names its
 * stars as the universe stop did.
 */
const atWholeUniverse = (stop: Stop): boolean => stop === 'universe' || stop === 'cluster' || stop === 'supercluster';

/**
 * What a stop names: its kinds of place, of the star you are at. Inside a galaxy (#928) the places are the galaxy layer's own:
 * at the galaxy its stars, at one of its stars that star's planets (`galaxyAnchorNamed`), and the rooms beside the galaxy.
 */
const namedAt = (
  target: Pick<VoyageTarget, 'stop' | 'systemId' | 'planetId' | 'heart'>,
  galaxies: ReadonlySet<string> | null,
  birth: BirthHolder | null,
) => {
  const { stop, systemId } = target;
  const own = ownAt(stop, systemId);
  const inGalaxy =
    galaxies !== null &&
    systemId !== null &&
    galaxies.has(systemId) &&
    (stop === 'galaxy' || stop === 'star' || stop === 'planet');
  return (anchor: SpaceAnchor): boolean => {
    if (!STOPS[stop].names.includes(anchor.kind) || birth?.unnamed(anchor.id) === true) return false;
    if (!inGalaxy) return own(anchor);
    return anchor.kind === 'station' ? stop === 'galaxy' && own(anchor) : galaxyAnchorNamed(anchor, target);
  };
};

/** The galaxies as drawn, kept the same object while nothing drawn of them changes (by their key), so the driver builds none again. */
function useKeptWorlds(next: VoyageGalaxies | null): VoyageGalaxies | null {
  const [kept, setKept] = useState(next);
  const same = (next?.key ?? null) === (kept?.key ?? null);
  // A change is taken while rendering, as React asks for a value worked out from the last render's: it settles in one more.
  if (!same) setKept(next);
  return same ? kept : next;
}

/**
 * What only the controller moves, as a string, to change the still frame's `redraw` under reduced motion, where there is
 * no loop to draw it: the field's pan, and how many times the ship was moved by a hand or a key, let go or called home
 * (the controller moves the ship in a frame, and a still frame is drawn only when something asks). Empty with motion, so
 * a drag never re-renders the stage while the loop is drawing it anyway.
 */
function useStillKey(controller: VoyageController, reducedMotion: boolean): string {
  return useSyncExternalStore(controller.subscribe, () => {
    if (!reducedMotion) return '';
    const pan = controller.fieldPan();
    return `${String(pan.x)},${String(pan.y)}|${String(controller.stillRedraws())}`;
  });
}

/** Where a flight to `view` goes, as the flight line says it. A visitor's whole universe is their friend's, not theirs. */
const destinationOf = (
  view: UniverseView,
  visitor: boolean,
  outer: boolean,
  web: boolean,
  hasWeb: boolean,
  group: string | null,
): string => {
  if (view.kind === 'universe')
    return visitor
      ? 'the whole universe'
      : outer
        ? 'beyond your universe'
        : web
          ? 'your whole universe'
          : group !== null
            ? group
            : hasWeb
              ? 'your first stars'
              : 'your universe';
  if (view.kind === 'system') return view.system.label;
  return view.selectedRegion?.label ?? view.planet.label;
};

/** Out of reach of assistive technology: the skip target between flights. */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

/**
 * While the camera flies (`to` is where; null between flights): one line saying where it is going, read out once, and a
 * tap anywhere skips to the end of the flight (the prototype's `skip`). The places are moving under the finger then, so
 * a tap is never taken for one of them. The tap target is named by the line itself, which is all a person sees of it.
 *
 * The tap target stays mounted between flights, letting every touch through and hidden from assistive technology. A
 * browser sends the rest of a touch to the element it started on: had the target gone on landing, fingers that came
 * down during a flight (a second pinch, a grab at the ship) would never be heard to move or lift again.
 */
function FlightLine({
  to,
  skippable,
  size,
  reducedMotion,
  onSkip,
}: {
  readonly to: string | null;
  /** A flight is under way, so a tap skips it. Before it (a ship being drawn into a place) the line only says where. */
  readonly skippable: boolean;
  readonly size: { readonly width: number; readonly height: number };
  readonly reducedMotion: boolean;
  readonly onSkip: () => void;
}) {
  const top = size.width >= DESKTOP_WIDTH ? size.height * FLIGHT_LINE_TOP.desktopShare : FLIGHT_LINE_TOP.phone;
  // The line stands inside a notch or cutout at either side.
  const insets = useSideInsets();
  const line = to === null ? null : `Going to ${to}`;
  // The line comes in with the flight and fades as the ship arrives, instead of vanishing: the words stay while they fade.
  const written = useFadingLine(line, reducedMotion);
  // What the line says is the same from a ship's fall to the flight: the live region holds only that, so a screen reader
  // hears it once. "Tap to skip" is a hint that is true only in a flight, so it stands outside the region, beside the words.
  const [hinted, setHinted] = useState(skippable);
  if (line !== null && skippable !== hinted) setHinted(skippable);
  const skipLabel = to === null ? undefined : skippable ? `${line ?? ''} · tap to skip` : undefined;
  return (
    <>
      {/* Never in the keyboard's tab order: between flights it is invisible, and during one focus on it would fall to the
      page on landing (React Native Web's Pressable makes itself a tab stop unless told `tabIndex={-1}`; `focusable` alone
      is ignored). Its role never changes: on the web the role picks the element, and a new element is the one thing
      the target must not become. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        pointerEvents={line === null || !skippable ? 'none' : 'auto'}
        focusable={false}
        tabIndex={-1}
        accessibilityRole="button"
        {...(skipLabel === undefined ? HIDDEN : { accessibilityLabel: skipLabel })}
        onPress={line === null || !skippable ? undefined : onSkip}
        testID="voyage-skip"
      />
      <View
        pointerEvents="none"
        style={[
          styles.flightLine,
          styles.flightWords,
          { top, left: spacing[4] + insets.left, right: spacing[4] + insets.right },
        ]}
        testID="voyage-flight-line"
      >
        {/* Always there, so a screen reader hears the line when it appears, once; empty between flights. */}
        <View accessibilityLiveRegion="polite">
          {written.text === null ? null : (
            <Animated.View style={{ opacity: written.opacity }}>
              <Text variant="label" color={space.label} align="center" testID="voyage-flight">
                {written.text}
              </Text>
            </Animated.View>
          )}
        </View>
        {written.text !== null && hinted ? (
          <Animated.View style={{ opacity: written.opacity }} {...HIDDEN}>
            <Text variant="label" color={space.label} align="center">
              {' · tap to skip'}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </>
  );
}

/** How long the flight line takes to come in, and to go as the ship arrives. */
const LINE_IN_MS = 160;
const LINE_OUT_MS = 480;

/**
 * The words of the flight line and how much of them shows: they come in when a flight starts and are kept while they fade
 * out after it ends. Under reduced motion they are there while the flight is and gone with it.
 */
function useFadingLine(line: string | null, reducedMotion: boolean): { text: string | null; opacity: Animated.Value } {
  const [opacity] = useState(() => new Animated.Value(0));
  const [kept, setKept] = useState<string | null>(line);
  // The newest words are kept for the fade after the flight. Set while rendering, as React asks for a value worked out from
  // the props.
  if (line !== null && line !== kept) setKept(line);
  useEffect(() => {
    if (line !== null) {
      if (reducedMotion) opacity.setValue(1);
      else Animated.timing(opacity, { toValue: 1, duration: LINE_IN_MS, useNativeDriver: false }).start();
      return;
    }
    if (reducedMotion) {
      opacity.setValue(0);
      return;
    }
    const out = Animated.timing(opacity, { toValue: 0, duration: LINE_OUT_MS, useNativeDriver: false });
    out.start(({ finished }) => {
      if (finished) setKept(null);
    });
    return () => out.stop();
  }, [line, reducedMotion, opacity]);
  return { text: line ?? (reducedMotion ? null : kept), opacity };
}

/** The planet the camera is at or going to, as the driver draws it: its world, what is charted and its palette. */
function usePlanetSurface(
  session: UniverseMapSession,
  state: SceneProps['state'],
  index: SceneProps['index'],
  view: UniverseView,
  visitor: boolean,
  landmarksByPlanet: ReadonlyMap<string, readonly CollectionLandmark[]> | undefined,
  onRefused: ((planetId: string) => void) | undefined,
): VoyagePlanet | null {
  const looks = looksOfState(state);
  const planet = view.kind === 'planet' ? view.planet : undefined;
  const earned = (planet === undefined ? undefined : landmarksByPlanet?.get(planet.objectId)) ?? NO_LANDMARKS;
  const plan = useMemo(
    () => (planet ? planPlanet(planet, index.regions.get(planet.objectId) ?? [], looksById(looks)) : undefined),
    [planet, index, looks],
  );
  const globe = useGlobeWorld(session, plan?.spec);
  // The world cannot be drawn: say so once for this planet, as the old planet stage does, so the screen falls back to its list.
  const refusedId = globe.status === 'refused' ? planet?.objectId : undefined;
  useEffect(() => {
    if (refusedId !== undefined) onRefused?.(refusedId);
  }, [refusedId, onRefused]);
  return useMemo(() => {
    if (!planet || !plan || globe.status !== 'ready') return null;
    // A friend shares no regions: their planet wears every continent in colour, as the old globe drew it, so it neither
    // looks unreached nor shows which places they have. Nothing on it is named, so nothing is tappable either.
    const charted = visitor
      ? Array.from({ length: plan.spec.siteCount }, (_, site) => ({ objectId: `${planet.objectId}:${site}`, site }))
      : plan.sites;
    const chart = chartWorld(globe.world, charted);
    const names = new Map((index.regions.get(planet.objectId) ?? []).map((region) => [region.objectId, region.label]));
    const hueShift = plan.look?.hueShift ?? 0;
    // Everything the painted texture depends on: a new look (its type or hue) repaints the globe as a new chart does.
    const sites = charted.map((site) => `${site.objectId}:${String(site.site)}`).join(',');
    return {
      key: `${planet.objectId}|${plan.spec.type}|${String(hueShift)}|${sites}`,
      planetId: planet.objectId,
      world: globe.world,
      chart,
      palette: paletteOf(plan.spec.type, hueShift),
      labels: visitor ? [] : labelPoints(chart),
      names,
      // A friend's planet shows nothing they earned (a visit shares no regions and no landmarks).
      landmarks: visitor ? [] : landmarkPoints(earned, plan.spec, globe.world, chart),
    };
  }, [planet, plan, globe, index, visitor, earned]);
}

/** A box no name may cover: the square round a body, `share` of its radius out from its middle. */
const squareAround = (anchor: SpaceAnchor, share: number) => {
  const reach = Math.max(anchor.radiusPx, MIN_BODY_RADIUS) * share;
  return { x: anchor.x - reach, y: anchor.y - reach, width: 2 * reach, height: 2 * reach };
};

/** A place's name, with what its station says on the map ("6 of 7 · Reel live"), as the old map shows it. */
const captioned = (anchor: SpaceAnchor): string =>
  anchor.mapCaption === undefined ? anchor.name : `${anchor.name} · ${anchor.mapCaption}`;

/** The square a station's picture covers. */
const stationBox = (anchor: SpaceAnchor): Box => {
  const width = stationSize(anchor.radiusPx);
  return { x: anchor.x - width / 2, y: anchor.y - width / 2, width, height: width };
};

/**
 * The names of the places on screen, placed so that none covers another or the header and chips: each tries below,
 * above, right and left of its place, and a name with no free spot is left out until the camera comes closer (its
 * button keeps the name for a screen reader). The place the camera is at is placed first, then planets, systems and
 * regions, then rooms.
 */
export function placeNames(
  anchors: readonly SpaceAnchor[],
  size: { readonly width: number; readonly height: number },
  focusId: string | null,
  hereId: string | null,
  hereAt: Point | null,
  ground: boolean,
  keepOff: readonly Box[],
  room: StageRoom | null = null,
) {
  const bands = nameBands(size.width >= DESKTOP_WIDTH ? LABEL_BANDS.desktop : LABEL_BANDS.phone, size.height, room);
  const here = hereId === null ? undefined : anchors.find((anchor) => anchor.id === hereId);
  const requests: LabelRequest[] = anchors.map((anchor) => ({
    id: anchor.id,
    // The pill hangs under the ship, which is over its region's point or, once the view has turned away, wherever it stands.
    anchor: anchor.id === hereId && hereAt !== null ? hereAt : { x: anchor.x, y: anchor.y },
    clearance:
      anchor.id === hereId
        ? HERE_GAP
        : anchor.kind === 'region'
          ? REGION_NAME_GAP
          : anchor.kind === 'station'
            ? stationSize(anchor.radiusPx) / 2 + BODY_NAME_GAP
            : Math.max(anchor.radiusPx, MIN_BODY_RADIUS) + BODY_NAME_GAP,
    width:
      anchor.id === hereId
        ? labelWidth(writtenName(anchor, hereId), PILL_PADDING + HERE_DOT_ROOM)
        : ground && anchor.kind === 'region'
          ? groundLabelWidth(writtenName(anchor, hereId))
          : labelWidth(writtenName(anchor, hereId)),
    height: ground && anchor.kind === 'region' && anchor.id !== hereId ? GROUND_LABEL.height : LABEL_HEIGHT,
    priority: (anchor.id === hereId ? 8 : 0) + (anchor.id === focusId ? 6 : 0) + (anchor.kind === 'station' ? 0 : 1),
  }));
  return new Map(
    placeLabels(requests, size, [
      { x: 0, y: 0, width: size.width, height: bands.top },
      { x: 0, y: size.height - bands.bottom, width: size.width, height: bands.bottom },
      ...keepOff,
      // ... and off the landed ship: the pill hangs under it, and where there is no room below it is left out, never set on it.
      ...(here === undefined ? [] : [shipBoxOf(hereAt ?? here, GROUND_SIZE)]),
    ]).map((label) => [label.id, label]),
  );
}

/** The name written beside a place: the region the ship stands on says so, as the prototype's pill does. */
const writtenName = (anchor: SpaceAnchor, hereId: string | null): string =>
  anchor.id === hereId ? `${anchor.name} · you are here` : captioned(anchor);

export function VoyageOverlay({
  bodies = 1,
  anchors,
  written,
  keepOff,
  room,
  railHits,
  calm,
  size,
  effects,
  stop,
  visitor,
  desktop,
  focusId,
  hereId,
  hereAt,
  ground,
  litId,
  fadedNames,
  onLight,
  onPlace,
  onBare,
  onStation,
  onDust,
  search,
  stars = [],
  stationLooks,
  reducedMotion,
  landmarks,
  pennantScale,
}: {
  /** How much of the stars' bodies is drawn, 0 to 1 (`web/web-look.ts`): 1 anywhere but between your first stars and the web. */
  readonly bodies?: number;
  readonly anchors: readonly SpaceAnchor[];
  /** The kinds whose names are written beside them at this stop; the others are named for a screen reader only. */
  readonly written: readonly SpaceAnchor['kind'][];
  /** Where no name may sit, beside the header and the chips: a star's sun. */
  readonly keepOff: readonly Box[];
  /** What the screen's chrome leaves of the stage, as the surface measured it; null where none was told. */
  readonly room: StageRoom | null;
  /** The rail's buttons: no place's tap target stands under one (`placeTargets`). */
  readonly railHits: readonly Box[];
  /** With Lately on, the stars and planets that are quiet: their names dim to 0.7. */
  readonly calm: ReadonlySet<string>;
  readonly size: { readonly width: number; readonly height: number };
  /** What the layers under the names read (`SceneEffects`). */
  readonly effects: ScreenEffects;
  readonly stop: Stop;
  readonly visitor: boolean;
  readonly desktop: boolean;
  readonly focusId: string | null;
  /** The region the ship stands on, named "you are here" under it; null above the ground. */
  readonly hereId: string | null;
  /** Where the pill hangs when the ship is not over its region's own point (the ground under the ship); null: on the region's point. */
  readonly hereAt: Point | null;
  /** The camera is at the ground: a region's name is written heavier and larger. */
  readonly ground: boolean;
  /** The place a finger, a mouse or the keyboard is on: its name comes forward (the scene lights it). */
  readonly litId: string | null;
  /** The names already faded in during this visit to the planet (`name-fade.tsx`). */
  readonly fadedNames: FadedNames;
  /** A place's button is touched, hovered or focused (`on`), or that ends. */
  readonly onLight: (id: string, on: boolean) => void;
  readonly onPlace: (id: string) => void;
  /**
   * A tap on the planet's land that no name took, under every name: focuses the opened region there, or on bare ground
   * opens the map of the whole planet (`bare-tap.ts`). At the planet stop and on the ground.
   */
  readonly onBare?: (event: GestureResponderEvent) => void;
  readonly onStation: (id: string) => void;
  readonly onDust: () => void;
  /** The sky's answer to an open search, drawn over everything but the buttons' touches. */
  readonly search?: SearchAnswer;
  /** The stars this stop draws, named or not: the whole sky from the whole universe, only the star you are at below it. */
  readonly stars?: readonly SpaceAnchor[];
  /** What each room's station is drawn from, by room id. */
  readonly stationLooks: ReadonlyMap<string, StationLook>;
  readonly reducedMotion: boolean;
  /** The pennants of the planet in view, by key, for their finish. */
  readonly landmarks: readonly LandmarkPoint[];
  readonly pennantScale: number;
}) {
  const shown = anchors.filter((anchor) => anchor.visible && anchor.kind !== 'landmark');
  const pennants = anchors.filter((anchor) => anchor.visible && anchor.kind === 'landmark');
  const stations = shown.filter((anchor) => anchor.kind === 'station');
  // A name fades in with the size of what it names, never pops; one too faint to see is not drawn (nor does it keep another
  // off), and its button stays.
  // As the camera climbs to the web and the bodies shrink away, names (and the stations' pictures) go with them: a name is
  // never full size beside a sun that is not.
  const kept = smoothStep(BODIES_NAMED_FROM, BODIES_NAMED_FULL, bodies);
  const smallStars = STOPS[stop].smallStarsNamed === true;
  const fades = new Map(
    shown.map((anchor) => [anchor.id, nameOpacity(anchor.kind, anchor.radiusPx, smallStars) * kept]),
  );
  const names = placeNames(
    shown.filter((anchor) => written.includes(anchor.kind) && (fades.get(anchor.id) ?? 1) >= NAME_LEAST),
    size,
    focusId,
    hereId,
    hereAt,
    ground,
    // A name is kept off the stations' pictures too, which are larger than the bodies they stand beside.
    [...keepOff, ...stations.map(stationBox)],
    room,
  );
  // Bodies orbit and pass close: crowded targets shrink and step apart so each stays a target of its own, and a view that
  // leans a star toward the right edge never leaves its button under the rail's: the hit area steps aside, the star stays.
  const targets = new Map(
    placeTargets(
      shown.map((anchor) => ({ id: anchor.id, x: anchor.x, y: anchor.y, size: target.comfortable })),
      railHits,
      size,
    ).map((box) => [box.id, box]),
  );
  // A friend's Universe: the systems you share are ringed under the names from the start, and read out as shared. Only
  // "What we have in common" dims the rest of the sky and the names of the systems that are not shared.
  const ringed = search?.shows === 'common' || search?.shows === 'rings' ? new Set(search.lit ?? []) : undefined;
  const dims = search?.shows === 'common';
  // At a cluster's stop on a phone the stars' names have a wider dark halo: the scenery behind them is busy.
  const haloed = stop === 'cluster' && strongNameHalo(size.width);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <SceneEffects effects={effects} size={size} stop={stop} visitor={visitor} desktop={desktop} />
      {/* Under every name, so a name always wins. It is neither named nor a tab stop: the region's name is the button a keyboard and a screen reader reach (and the chip "Map of …" on the ground), and it answers the sea and land not reached the same way, so it never tells a person which land is closed. */}
      {onBare ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          focusable={false}
          tabIndex={-1}
          accessibilityRole="button"
          {...HIDDEN}
          onPress={onBare}
          testID={ground ? 'voyage-ground-press' : 'voyage-globe-press'}
        />
      ) : null}
      {ringed ? <CommonSky shared={[...ringed]} anchors={stars} size={size} dim={dims} /> : null}
      {stations.length > 0 ? (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, kept < 1 ? { opacity: kept } : null]}>
          <StationLayer anchors={stations} looks={stationLooks} reducedMotion={reducedMotion} />
        </View>
      ) : null}
      {pennants.length > 0 ? <Pennants anchors={pennants} landmarks={landmarks} scale={pennantScale} /> : null}
      {shown.map((anchor) => {
        const box = targets.get(anchor.id)!;
        if (anchor.kind === 'dust')
          return (
            <BodyTarget
              key={anchor.id}
              x={box.x}
              y={box.y}
              size={box.size}
              floor={CROWDED_TARGET}
              tabbable={onStage({ x: box.x, y: box.y, size: Math.max(box.size, CROWDED_TARGET) }, size)}
              label="Dust: something is forming"
              onPress={onDust}
              testID={`voyage-dust-${anchor.id}`}
            />
          );
        // Stations and pennants are not bodies: a station is a room, a pennant is never in this list (`Pennants`).
        // The new look calls a system a star in every word (D1, 30 November), so a screen reader hears "a star".
        const kind =
          anchor.kind === 'station' || anchor.kind === 'landmark'
            ? undefined
            : anchor.kind === 'system'
              ? 'star'
              : anchor.kind;
        const name = names.get(anchor.id);
        // Common: the names of systems you do not share drop to 0.4; those you share are announced as such.
        const shared = anchor.kind === 'system' && ringed?.has(anchor.id) === true;
        const unshared = dims && anchor.kind === 'system' && !shared;
        return (
          <View key={anchor.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {name === undefined ? null : dims && (shared || unshared) ? (
              // While "What we have in common" is on, each system's name has a wrapper that says how much light it keeps.
              <View
                pointerEvents="none"
                testID={`voyage-name-${anchor.id}`}
                style={[StyleSheet.absoluteFill, unshared ? UNSHARED_NAME : null]}
              >
                <MapLabel
                  label={name}
                  text={writtenName(anchor, hereId)}
                  variant="plain"
                  calm={calm.has(anchor.id)}
                  fade={fades.get(anchor.id) ?? 1}
                  lit={litId === anchor.id}
                />
              </View>
            ) : (
              <WrapRegionName
                id={anchor.id}
                faded={fadedNames}
                fade={anchor.kind === 'region'}
                reducedMotion={reducedMotion}
              >
                <MapLabel
                  label={name}
                  text={writtenName(anchor, hereId)}
                  variant={
                    anchor.id === hereId ? 'here' : anchor.kind === 'region' ? (ground ? 'ground' : 'land') : 'plain'
                  }
                  calm={calm.has(anchor.id)}
                  fade={fades.get(anchor.id) ?? 1}
                  lit={litId === anchor.id}
                  strongHalo={haloed && anchor.kind === 'system'}
                />
              </WrapRegionName>
            )}
            <BodyTarget
              x={box.x}
              y={box.y}
              size={box.size}
              floor={CROWDED_TARGET}
              tabbable={onStage({ x: box.x, y: box.y, size: Math.max(box.size, CROWDED_TARGET) }, size)}
              label={
                anchor.kind === 'station'
                  ? `${anchor.name}, a room`
                  : shared
                    ? `${anchor.name}, ${KIND_PHRASE.star}, you have this too`
                    : anchor.name
              }
              {...(kind && !shared ? { kind } : {})}
              onLight={(on) => onLight(anchor.id, on)}
              onPress={() => (anchor.kind === 'station' ? onStation(anchor.id) : onPlace(anchor.id))}
              testID={`voyage-${anchor.kind}-${anchor.id}`}
            />
          </View>
        );
      })}
      {search && ringed === undefined ? <SearchSky answer={search} anchors={stars} size={size} scale={bodies} /> : null}
    </View>
  );
}

/** A region's name comes in over a moment as it is first drawn (`name-fade.tsx`); every other name is as it was. */
function WrapRegionName({
  id,
  faded,
  fade,
  reducedMotion,
  children,
}: {
  readonly id: string;
  readonly faded: FadedNames;
  readonly fade: boolean;
  readonly reducedMotion: boolean;
  readonly children: ReactNode;
}) {
  return fade ? (
    <NameFadeIn id={id} faded={faded} reducedMotion={reducedMotion}>
      {children}
    </NameFadeIn>
  ) : (
    children
  );
}

/**
 * The pennants of what the person earned on the planet in view, where the globe faces the camera: the old globe's
 * `LandmarkMark`, standing on its spot. Not a place: never tapped, never a target for the ship, and hidden from
 * assistive technology, which reads the landmarks in the collection's list. It does not move, so reduced motion changes
 * nothing about it.
 */
function Pennants({
  anchors,
  landmarks,
  scale,
}: {
  readonly anchors: readonly SpaceAnchor[];
  readonly landmarks: readonly LandmarkPoint[];
  readonly scale: number;
}) {
  const tiers = new Map(landmarks.map((landmark) => [landmark.key, landmark.tier]));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN} testID="voyage-pennants">
      <Svg width="100%" height="100%">
        {anchors.map((anchor) => {
          // An anchor of a landmark the planet no longer holds (a frame older than the read) is not drawn.
          const tier = tiers.get(anchor.id);
          return tier === undefined ? null : (
            <LandmarkMark key={anchor.id} at={{ x: anchor.x, y: anchor.y }} tier={tier} scale={scale} />
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  flightLine: { position: 'absolute', left: spacing[4], right: spacing[4] },
  flightWords: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
