/**
 * The trial's stage: what the Universe screen draws, instead of the map's own stage, when this device tries the new look.
 * It lays the universe out as the map does, works out where the person is (`targetOf`) and which planet is drawn as one
 * world (`usePlanetSurface`), hands both to the controller, and puts the named buttons over the canvas. The camera, the
 * globe and the ship are the driver's (`voyage-driver.ts`); the gestures are the controller's.
 */
import { useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import type { AccountScope, CollectionLandmark } from '@knowscroll/client-core';
import { useFlightRecorder, useFrameTimeRecorder, useGestureRecorder } from '../frame-rate/frame-rate-readout';
import type { SceneProps } from '../scene-parts';
import { layOutUniverse, looksById, looksOfState } from '../space/space-model';
import type { SpaceAnchor, SpaceFailure } from '../space/space-surface';
import { Unavailable } from '../space/space-stage';
import { SpaceView, type SpaceOverlayInfo } from '../space/space-view';
import type { UniverseView } from '../universe-layout';
import { calmNames } from './calm-names';
import { GroupNames } from './groups/group-names';
import { nameOfGroup, superclusterOfGroup } from './groups/group-view';
import { usePlaceGroups } from './groups/use-place-groups';
import type { GalaxyWorldData } from './galaxy/galaxy-data';
import { HeartMark } from './galaxy/galaxy-heart';
import { galaxyAtHeart, GalaxyFallDoorContext, heartPressable, useFallDoorState } from './galaxy/galaxy-fall-door';
import { GalaxyFallStageOnDemand } from './galaxy/load-galaxy-fall';
import { galaxyAtStop } from './galaxy/galaxy-moment-flow';
import { GalaxyMomentLayer } from './galaxy/galaxy-moment-stage';
import { STOPS, targetOf } from './ladder';
import { goToStop } from './rail-stops';
import { LevelRail } from './level-rail';
import { NOWHERE, type Stands } from './ground-home';
import type { VoyageInputs } from './voyage-controller';
import { FallInContext } from './fall-in';
import { OuterField } from './outer/outer-field';
import type { OuterStop } from './outer/outer-stop';
import { WebHere } from './web/web-here';
import { BODIES_NAMED_FROM } from './web/web-look';
import type { OuterFriends } from './outer/use-outer-friends';
import type { GalaxyMomentRun } from './voyage-control';
import type { SearchAnswer } from './search-sky';
import { ShipHandleContext } from './ship-handle';
import { BirthCoreLayer } from './birth/birth-core-layer';
import { StageRoomContext } from './stage-room';
import { useBirthHold } from './birth/use-birth-hold';
import { StageEffects, useScreenEffects } from './screen-layers';
import { stationLookOf } from './station-look';
import type { LandmarkPoint } from './landmark-points';
import { destinationOf, FlightLine } from './flight-line';
import { namedAt, ownAt } from './named-places';
import { squareAround } from './place-names';
import { usePlanetSurface } from './use-planet-surface';
import { useStageController } from './use-stage-controller';
import { useStageElement } from './use-stage-element';
import { useGalaxyAt, useGalaxyWorlds } from './use-stage-galaxies';
import { useStageGroups, useStageOuter } from './use-stage-outer';
import { useStageRail } from './use-stage-rail';
import { useStillCamera } from './use-still-camera';
import { VoyageOverlay } from './voyage-overlay';

export { placeNames } from './place-names';
export { VoyageOverlay };

const NO_PENNANTS: readonly LandmarkPoint[] = [];
const NO_GALAXY_WORLDS: readonly GalaxyWorldData[] = [];
/** A pennant on the ground stands this much larger than on a globe seen from orbit (the landed map's 1.3). */
const GROUND_PENNANT_SCALE = 1.3;

/** A star's sun keeps names off its glow as well as its disc: this many of its radii. */
const SUN_CLEARANCE = 1.4;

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
  const friends = outerFriends?.friends;
  const { outer, outerState, outerOn, webOn, webAllowed, groupsOn, inView, clampOuterPan } = useStageOuter({
    outerStop,
    hasWeb,
    groups,
    index,
    state,
    friends,
    size,
  });
  // What the ship stands on at the ground: the controller says it, since the land under the ship changes between renders.
  const [stands, setStands] = useState<Stands>(NOWHERE);
  const fallIn = useContext(FallInContext);
  // Your own Universe in the new look answers a tap on the ship with its sheet and offers "Recentre" when it is loose.
  const shipHandle = useContext(ShipHandleContext);
  // What the edges of the sky, the veils and the shades read: told by the controller, written without a render.
  const effects = useScreenEffects();
  const { galaxySet, heartOn, galaxyAt } = useGalaxyAt({ groupsOn, groups, visitor, outerState, view });
  const here = targetOf(view, outerOn, webOn, inView, galaxyAt);
  const voyageGroups = useStageGroups({ outer, groups, groupsOn, here, inView });
  const galaxyWorlds = useGalaxyWorlds({ groups, galaxySet, space, index });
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
  const { controller, lit, light, fadedNames } = useStageController(inputs, flying);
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
  const { rail, railSwitch, insets, railMarks, railHits } = useStageRail({
    stop,
    systemId,
    galaxyAt,
    visitor,
    outer,
    webAllowed,
    groupsOn,
    groups,
    inView,
    size,
    desktop,
  });
  /** The place the camera is at: its name wins a crowded spot. */
  const focusId = inputs.target.regionId ?? inputs.target.planetId ?? inputs.target.systemId;
  /** On the ground, the opened region the ship stands on: its name is a "you are here" pill under the ship. */
  const hereId = stands.id;
  const hereAt = stands.at;
  const camera = useStillCamera({
    controller,
    state,
    inputs,
    space,
    systemId,
    planet,
    outer,
    friends,
    outerFriends,
    room,
    webAllowed,
  });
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

  const { stage, focusStage, inFront, measure } = useStageElement(controller, state);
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
