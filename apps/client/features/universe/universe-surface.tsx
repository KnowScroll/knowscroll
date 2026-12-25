import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NO_COLLECTION, type AccountScope } from '@knowscroll/client-core';
import type { RoomStation } from '@knowscroll/contracts';
import type { SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import { content, layer, layout, radius, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Tag, Text, useDisplay } from '@knowscroll/ui';
import { Reveal, type Rising } from './animation/animated';
import type { AnimationPlayer } from './animation/player';
import { stepChrome } from './animation/step-chrome';
import { useUniverseAnimation } from './animation/use-universe-animation';
import { useContextReturn } from './use-context-return';
import { KeyScopeContext } from './voyage/key-scope';
import { CollectionSection, CollectionSheet, LandmarkCard } from './collection/collection-parts';
import { collectionViewOf } from './collection/collection-view';
import { OrbitDial } from './dial/orbit-dial';
import { FrameRateFigure } from './frame-rate/frame-rate-readout';
import { SimpleUniverse } from './simple/simple-universe';
import { EmptySky } from './empty-sky/empty-sky';
import { UniverseBackdrop } from './universe-backdrop';
import { PlanetCard, RegionCard, SystemCard } from './universe-cards';
import { useAwayCard } from './universe-away-card';
import { UniverseHeader } from './universe-header';
import { isQuiet, planetCountOf, viewFor, type Size, type UniverseIndex, type UniverseView } from './universe-layout';
import { FIRST_STARS_LINE, starLine, universeLine } from './universe-lines';
import { countOf } from './universe-lists';
import { UniversePanel, UniverseSettings } from './universe-panel';
import { UniverseSearchPanel } from './universe-search-panel';
import { sameSystems } from './universe-search';
import { SpaceChip } from './space-chip';
import { SystemFindsSheet } from './system-finds-sheet';
import { UniverseStage } from './universe-stage';
import {
  answerHomeNote,
  homeNote,
  homeNoteAsked,
  lastLandedLabel,
  LATELY_NOTE,
  showNote,
  subscribeNote,
} from './universe-note';
import { planetsShown, starsShown, useHeldPlaces } from './voyage/birth/held-places';
import { OverStopContext } from './voyage/over-stop';
import { AllFriendsChip, AllFriendsSheet } from './voyage/outer/all-friends-list';
import { FriendSheet } from './voyage/outer/friend-sheet';
import { friendsLine, OWN_UNIVERSE_NAME } from './voyage/outer/outer-copy';
import { useOuterStop, useOuterStopState } from './voyage/outer/outer-stop';
import {
  groupInView,
  nameOfGroup,
  outwardOfGroup,
  ownGalaxies,
  superclusterOfGroup,
  systemOfPlace,
} from './voyage/groups/group-view';
import { usePlaceGroups } from './voyage/groups/use-place-groups';
import { GalaxyFallDoorContext, useFallDoorState } from './voyage/galaxy/galaxy-fall-door';
import { HoleCard } from './voyage/galaxy/galaxy-heart';
import { galaxyWords } from './voyage/galaxy/galaxy-words';
import { climbOneStop } from './voyage/ladder';
import { useOuterFriends } from './voyage/outer/use-outer-friends';
import { NoteLine } from './voyage/note-line';
import { PlanetMapScreen } from './voyage/maps/planet-map-screen';
import { RegionMapScreen } from './voyage/maps/region-map-screen';
import { returnOffered, returnTarget, type ReturnTarget } from './voyage/return-chip';
import { ShipHandleContext, type ShipHandle } from './voyage/ship-handle';
import { ShipSheet } from './voyage/ship-sheet';
import { CAPTION_BELOW_GLOBE, captionBelowGlobe } from './voyage/voyage-chains';
import { StageRoomContext } from './voyage/stage-room';
import { railBoxes, railClearance } from './voyage/level-rail';
import { railOf } from './voyage/rail-stops';
import { useSideInsets } from './voyage/use-side-insets';
import { globePlacement } from './planet/planet-globe';
import { paletteOf } from './planet/planet-palette';
import { planPlanet } from './planet/planet-plan';
import { lowMemoryDevice } from './space/low-memory-device';
import { looksById, looksOfState } from './space/space-model';
import type { SpaceFailure } from './space/space-surface';
import type { UniverseMapSession, UniverseViewState } from './universe-session';

/**
 * Below this height a screen cannot hold the full landmark card under the map's sun and above its chips (Safari on a
 * 390 x 664 phone, Android Chrome at 360 x 640), so the card is one line there.
 */
const FULL_CARD_MIN_HEIGHT = 760;

/**
 * Where the globe's name and hint start, as a share of the stage's height: just under the globe (`globePlacement`).
 * With less than this much room between there and the stack of chips below, the caption is set in its compact form (D-392).
 */
const CAPTION_TOP_SHARE = 0.62;
const CAPTION_FULL_ROOM = 112;
/** The air kept between the caption and the chips under it. */
const CAPTION_GAP = 8;

/** A planet with no formed region: one list, so a map's props stay the same between renders. */
const NO_REGIONS: readonly SceneDescriptor[] = [];

/** The colour of the globe's hint, from the design. */
const HINT_COLOUR = '#B8E2E3';
/** The new look's hint under a globe: the prototype's, with no mark beside it. */
const VOYAGE_HINT_COLOUR = '#9CE8F0';

/**
 * A friend's universe seen as a visitor (U06): the visitor bar goes on top, the map is named after its
 * owner, and the controls that only mean something for your own universe (Lately, the region hint) go.
 */
export interface VisitorChrome {
  readonly ownerName: string;
  readonly bar: ReactNode;
  /** The row at the bottom of the map (U06's one lock chip). */
  readonly footer?: ReactNode;
  /** The new look's "What we have in common" (Round 7.3). Never given in the old look or when your own names are not in hand. */
  readonly inCommon?: VisitorInCommon;
}

/** "What we have in common" on a friend's whole-universe stop: the chip, and what the sky shows while it is on. */
export interface VisitorInCommon {
  /** The chip, drawn with the other chips at the whole-universe stop. */
  readonly chip: ReactNode;
  readonly on: boolean;
  /** The friend's systems you also have, by public id. */
  readonly shared: readonly string[];
}

/**
 * The Universe as the artboards draw it: the map fills the screen, the header and chips float
 * over it. Desktop Browse and Settings overlay the map without changing its viewport (D02 amendment).
 */
export function UniverseSurface({
  session,
  state,
  index,
  status,
  visitor,
  stations,
  onStation,
  notice,
  scope,
  voyage = false,
  onFriend,
  emptySky,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  /** A quiet pill over the map: "Drawing…" or "Last map shown". */
  readonly status: string | undefined;
  readonly visitor?: VisitorChrome;
  /** The room stations of the person's own map. Never a friend's: a visit shows only what the friend shares. */
  readonly stations?: readonly RoomStation[];
  /** A tap on a station, or its row in the list, opens that room. */
  readonly onStation?: (roomId: string) => void;
  /** A quiet notice the map carries (the new-place views cannot be shown): the top row of the bottom stack, above the card. */
  readonly notice?: ReactNode;
  /** The person's own scope, which reads a system's Reels and Scrolls. Never given on a friend's universe. */
  readonly scope?: AccountScope;
  /**
   * This device is trying the new look: the map is one camera that flies, so the animated steps down and the cross-fade
   * up are not played. A friend's universe takes it too.
   */
  readonly voyage?: boolean;
  /** A tap on a friend's universe at the outer stop (or its row in the list): the visit route. Own universe only. */
  readonly onFriend?: (handle: string) => void;
  /**
   * The new look on an account with no place and no dust: the sky draws a sleeping core and three sparks instead of the
   * plain empty screen, which `fallback` is, for when 3D cannot be drawn. Search, Lately and the list are not offered.
   */
  readonly emptySky?: { readonly fallback: ReactNode };
}) {
  const { breakpoint } = useDisplay();
  const insets = useSafeAreaInsets();
  const sides = useSideInsets();
  const { height: windowHeight } = useWindowDimensions();
  // Desktop navigation overlays the map; it never reserves a column.
  const wide = breakpoint === 'desktop';
  const view = viewFor(index, state.focusId, state.landed);
  // The places the stage holds back for a birth in the sky are not counted in the header until they show.
  const held = useHeldPlaces();
  // `own` is the one answer to "is this your own Universe in the new look": the notes, the maps and the outer stop read it.
  const own = voyage && !visitor;
  // The outer stop: past the rim among your friends' universes. Only the person's own signed-in Universe has one, and only
  // in the new look; the screen gives no store otherwise. The stage is handed it, not left to work it out again.
  const outerStore = useOuterStop();
  const outer = own && outerStore !== null && onFriend !== undefined ? { store: outerStore, onFriend } : null;
  const outerState = useOuterStopState(outer?.store ?? null);
  const atOuter = outer !== null && outerState.on && view.kind === 'universe';
  // Your universe as the whole web, between your first stars and the outer stop (`voyage/web/`): the stage says it has one.
  const atWeb = outer !== null && outerState.web && view.kind === 'universe';
  const outerFriends = useOuterFriends(scope, atOuter);
  // A tap on a friend's bubble opens their card (the visit is its one action); the list's rows go straight to the visit.
  const [friendCard, setFriendCard] = useState<string | null>(null);
  const cardFriend =
    atOuter && !outerState.listOpen && friendCard !== null
      ? outerFriends.friends.find((friend) => friend.handle === friendCard)
      : undefined;
  if (friendCard !== null && cardFriend === undefined) setFriendCard(null);
  const places = session.places();
  const panel = wide && !emptySky && (state.overlay === 'outline' || state.overlay === 'search');
  const settings = wide && state.overlay === 'settings';
  const surface = useRef<ComponentRef<typeof View>>(null);
  // Gives the keyboard to a control of this screen by its test id, once the drawing that held it has gone.
  const focusInSurface = (testId: string) => {
    if (Platform.OS !== 'web') return;
    requestAnimationFrame(() =>
      (surface.current as unknown as HTMLElement | null)
        ?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
        ?.focus(),
    );
  };
  const focusStage = () => focusInSurface('voyage-stage');
  const focused = places.find((place) => place.id === state.focusId);
  const picked = state.selectedId ? places.find((place) => place.id === state.selectedId) : undefined;
  // Landmarks, the Orbit and the next Part are the person's own: a friend's universe is given none (D-214).
  const collection = useMemo(
    () => collectionViewOf(visitor ? NO_COLLECTION : state.collection.collection, index),
    [visitor, state.collection.collection, index],
  );
  const [dustNote, setDustNote] = useState(false);
  // Where the open card's top edge stands, from the bottom of the stage, once the card and the stack under it are drawn.
  const [bottomStackHeight, setBottomStackHeight] = useState(0);
  const [captionHeight, setCaptionHeight] = useState(0);
  /** Where the planet's title stands in its caption, once measured: the title keeps clear of the level rail's marks. */
  const [titleBox, setTitleBox] = useState<{ readonly y: number; readonly height: number } | null>(null);
  // Where the header's block ends, for the stage's names (`StageRoomContext`).
  const [topHeight, setTopHeight] = useState(0);
  const [cardTopInStack, setCardTopInStack] = useState<number | undefined>(undefined);
  const [refusedPlanetId, setRefusedPlanetId] = useState<string | null>(null);
  // Why 3D cannot be drawn, if it cannot: the tab is then the Simple lists, by itself (D-111).
  const [unavailable, setUnavailable] = useState<SpaceFailure | null>(() => (lowMemoryDevice() ? 'low-memory' : null));
  const searching = state.overlay === 'search' && !emptySky;
  const controls = wide ? (
    <View style={styles.desktopControls}>
      {emptySky ? null : (
        <SpaceChip
          label="Browse"
          icon="search"
          variant="solid"
          testID="universe-browse"
          onPress={() => session.showOverlay('outline')}
        />
      )}
      <SpaceChip
        label="Settings"
        variant="solid"
        testID="universe-settings"
        onPress={() => session.showOverlay('settings')}
      />
    </View>
  ) : null;
  const openSearch = () => session.showOverlay('search');
  // The new look on a desktop keeps the phone's tools in the header (#951, the owner's G7.3 answer): the search circle
  // opens Browse (its search and the whole list, as the Browse chip did), Lately is a chip, and Settings is the last of
  // them and keeps Simple drawing. The old look, and the plain lists of Simple drawing, keep the Browse and Settings chips.
  const desktopTools = wide && voyage;
  // The new look lights the systems that hold a match for what is typed: the search card reports them.
  const [litSystems, setLitSystems] = useState<readonly string[] | null>(null);
  const keepLit = useCallback(
    (next: readonly string[] | null) => setLitSystems((current) => (sameSystems(current, next) ? current : next)),
    [],
  );
  // On a friend's whole-universe stop the sky rings the systems you share from the start, and "What we have in common"
  // dims the rest; with none shared there is nothing to show.
  const commonOf = visitor?.inCommon;
  const shared = voyage && view.kind === 'universe' ? commonOf?.shared : undefined;
  const sharedOn = commonOf?.on === true;
  const searchAnswer = useMemo(
    () =>
      voyage && searching && !wide
        ? { lit: litSystems }
        : shared && shared.length > 0
          ? { lit: shared, shows: sharedOn ? ('common' as const) : ('rings' as const) }
          : undefined,
    [voyage, searching, wide, litSystems, shared, sharedOn],
  );
  // A planet in view: what its globe and map are drawn from, which also gives the plain list its order.
  const looks = looksOfState(state);
  const planet = view.kind === 'planet' ? view.planet : undefined;
  const { palette } = usePlanetPlan(planet, index, looks);
  // The whole tab is the two plain lists: by the setting, because 3D failed, or for one planet whose world cannot be drawn.
  const simpleDrawing = state.detail === 'low' || unavailable !== null;
  // A dropped context is not the person's choice: the lists stand in while 3D is tried again, and the "Simple view" switch
  // keeps saying only what they chose (#932). Every other reason (no WebGL, low memory) still shows it on.
  const drawingLost = unavailable === 'context-lost';
  const simpleOn = state.detail === 'low' || (unavailable !== null && !drawingLost);
  useContextReturn(
    drawingLost && state.detail !== 'low',
    useCallback(() => setUnavailable((current) => (current === 'context-lost' ? null : current)), []),
  );
  const simple = simpleDrawing || (view.kind === 'planet' && refusedPlanetId === view.planet.objectId);
  // Whether your Universe has a web stop is worked out here, once (your own, 3D drawn, a star on the map), and handed to the
  // stage: not read from the store the stage fills in an effect, so no frame of a mount says "All of it" for a stop that is
  // about to be "Your first stars".
  const hasWeb = outer !== null && !simpleDrawing && !emptySky && index.systems.length > 0;
  // Your stars have groups (#871), and the stage that draws them is up: the group in view is the stop at the whole universe.
  const groupsRead = usePlaceGroups();
  const groupStop =
    hasWeb && groupsRead !== null && view.kind === 'universe' && !outerState.on && !outerState.web
      ? groupInView(groupsRead.groups, outerState.group, systemOfPlace(index.byId, state.lastPlace?.id))
      : null;
  // From a star of a universe with groups, Back lands in the star's cluster and is named for it (#871).
  const starBackName =
    hasWeb && groupsRead !== null && view.kind === 'system'
      ? nameOfGroup(groupsRead.groups, groupsRead.groups.starIn.get(view.system.objectId)?.cluster ?? '')
      : undefined;
  // The fall into a black hole (#983), where the screen gives one: the card begins it, and while it runs the card, the chips and the
  // hints are put away and the header says what the fall says.
  const fallDoor = useContext(GalaxyFallDoorContext);
  const fall = useFallDoorState(fallDoor);
  // Inside a galaxy (#928; your own Universe, 3D drawn, the groups read naming one): the header says what the gallery's did.
  const galaxies = hasWeb ? ownGalaxies(groupsRead?.groups ?? null, Boolean(visitor)) : null;
  const galaxyHeaderOf = (shown: UniverseView) => {
    if (galaxies === null || galaxies.size === 0 || outer === null) return undefined;
    const system =
      shown.kind === 'system' ? shown.system.objectId : shown.kind === 'planet' ? shown.planet.parentId : null;
    const words =
      (outerState.heart ? fall.words : null) ??
      galaxyWords(shown, galaxies, outerState.heart, index, starBackName ?? OWN_UNIVERSE_NAME);
    if (words === undefined || system === null) return undefined;
    return {
      title: words.title,
      line: words.line,
      backLabel: words.back,
      onBack: () => {
        // A fall into the black hole takes Back first, as the key does.
        if (fallDoor?.close() === true) return;
        if (outerState.heart) outer.store.leaveHeart();
        else climbOneStop(session, shown, galaxies);
      },
    };
  };
  const turnSimple = (on: boolean) => {
    if (!on) setUnavailable(null);
    session.setSimple(on);
  };
  // The new look's note line (Round 7.3): Lately turned on, and "Home." after the crossing home. Only on your own Universe.
  const latelyWas = useRef(state.lately);
  useEffect(() => {
    const was = latelyWas.current;
    latelyWas.current = state.lately;
    if (own && !was && state.lately) showNote(LATELY_NOTE, 'own');
  }, [own, state.lately]);
  // The film home asked for "Home." (a friend's screen asks, this one answers once its map is in hand): where you last
  // landed, when that place is still here, else nothing.
  const homeAsked = useSyncExternalStore(subscribeNote, homeNoteAsked, homeNoteAsked);
  const mapKnown = state.read.status !== 'idle' && state.read.status !== 'loading';
  useEffect(() => {
    if (!own || !homeAsked || !mapKnown) return;
    const text = homeNote(lastLandedLabel(state.lastPlace, session.places()));
    answerHomeNote();
    if (text !== null) showNote(text, 'own');
  }, [own, homeAsked, mapKnown, state.lastPlace, session]);
  // The ship (Round 7.3): a tap opens its sheet, and a ship let go in empty sky is offered back by "Recentre". Your own
  // Universe only: a friend's map keeps no last place, so a sheet there could not say where you last landed.
  // The sheet is about where the ship last landed: it belongs to the view it was opened in, so a step to another place, a
  // card, a map or a search puts it away.
  const viewKey = `${String(state.focusId)}|${String(state.landed)}|${String(state.overlay)}|${String(state.selectedId)}`;
  const [shipSheetAt, setShipSheetAt] = useState<string | null>(null);
  const shipSheetOpen = shipSheetAt === viewKey;
  const [shipLoose, setShipLoose] = useState(false);
  const [recentreRun, setRecentreRun] = useState(0);
  const shipHandle = useMemo<ShipHandle | null>(
    () =>
      own && !simple
        ? {
            onTapped: () => setShipSheetAt((at) => (at === viewKey ? null : viewKey)),
            onLoose: setShipLoose,
            recentre: recentreRun,
          }
        : null,
    [own, simple, recentreRun, viewKey],
  );
  // The new look's maps of the planet (Round 7.3): only on the person's own landed planet, with 3D drawn.
  const trialMaps = own && !simple;
  const mapPlanet = trialMaps && view.kind === 'planet' && view.landed ? view.planet : undefined;
  const mapRegions = useFormedRegions(index, mapPlanet?.objectId);
  // A map opens only for a planet with a formed region to show: none, and there is nothing to map (D-109).
  const mapOffered = mapPlanet !== undefined && mapRegions.length > 0;
  const regionOfMap =
    mapPlanet && state.overlay === 'place' && view.kind === 'planet' ? view.selectedRegion : undefined;
  const mapOpen = mapPlanet !== undefined && (state.overlay === 'planet-map' || regionOfMap !== undefined);
  // With the maps drawn, a region's own map takes the place of its card; Simple drawing keeps the card.
  const regionCard = state.overlay === 'place' && focused?.kind === 'region' && !mapOpen ? focused : undefined;
  const mapLooks = useMemo(() => looksById(looks), [looks]);
  const openMap = useCallback(() => session.showOverlay('planet-map'), [session]);
  // Simple drawing has no planet's map: one open when the tab turns Simple closes.
  useEffect(() => {
    if (simple && state.overlay === 'planet-map') session.showOverlay(null);
  }, [simple, state.overlay, session]);
  const backOfMap = useCallback(() => void session.back(), [session]);
  const chooseRegion = useCallback((regionId: string) => void session.focus(regionId), [session]);
  const sessionLive = useCallback(() => session.getState().read.active, [session]);
  // Closing the planet's map leaves the keyboard on the chip that opened it. (The region's map restores focus itself.)
  const closedMap = useRef(false);
  useEffect(() => {
    const was = closedMap.current;
    closedMap.current = state.overlay === 'planet-map';
    if (Platform.OS !== 'web' || !was || state.overlay === 'planet-map' || mapOpen) return;
    const frame = requestAnimationFrame(() =>
      (surface.current as unknown as HTMLElement | null)
        ?.querySelector<HTMLElement>('[data-testid="universe-map-open"]')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [state.overlay, mapOpen]);
  const previousOverlay = useRef(state.overlay);
  useEffect(() => {
    const previous = previousOverlay.current;
    previousOverlay.current = state.overlay;
    if (Platform.OS !== 'web' || !wide || (state.overlay !== null && state.overlay !== 'place') || mapOpen) return;
    const trigger =
      previous === 'settings'
        ? 'universe-settings'
        : previous === 'outline' || previous === 'search'
          ? // The new look's desktop opens Browse from the search circle (#951): the keyboard goes back to it.
            desktopTools && !simple
            ? 'universe-search'
            : 'universe-browse'
          : undefined;
    if (!trigger) return;
    // Wait until the modal has released its focus trap and the map's own focus effect has run.
    // A stop with no search circle (past your rim) has no trigger on screen: the Browse chip, if any, takes it.
    const frame = requestAnimationFrame(() => {
      const root = surface.current as unknown as HTMLElement | null;
      (
        root?.querySelector<HTMLElement>(`[data-testid="${trigger}"]`) ??
        root?.querySelector<HTMLElement>('[data-testid="universe-browse"]')
      )?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [state.overlay, wide, mapOpen, desktopTools, simple]);
  // The three steps down are animated (D-114); none plays under reduced motion, with Simple drawing or on the desktop layout (D02).
  const [stageSize, setStageSize] = useState<Size>({ width: 390, height: 640 });
  const placement = useMemo(() => {
    const { x, y, diameter } = globePlacement(stageSize);
    return { x, y, radius: diameter / 2 };
  }, [stageSize]);
  const animation = useUniverseAnimation({
    session,
    view,
    looks,
    enabled: !state.reducedMotion && !simple && !wide && !voyage,
    globe: placement,
  });
  const step = animation.active;
  const stepKind = step?.kind;
  const chrome = useMemo(
    () => (stepKind === undefined ? undefined : stepChrome(stepKind, stageSize)),
    [stepKind, stageSize],
  );
  // A globe only turns: there is nothing to zoom.
  const globe = view.kind === 'planet' && !view.landed && !simple;
  const dialOpen = !wide && !simple && state.overlay === 'outline';
  const stationsOfOwn = visitor ? undefined : stations;
  // D02 names what a system holds under its title.
  const systemFacts =
    wide && view.kind === 'system'
      ? [
          countOf(planetCountOf(index, view.system.objectId), 'planet'),
          ...(stationsOfOwn
            ? [countOf(stationsOfOwn.filter((s) => s.placement.systemId === view.system.objectId).length, 'room')]
            : []),
        ].join(' · ')
      : undefined;

  const card: ReactNode = regionCard ? (
    <RegionCard session={session} state={state} place={regionCard} solid={simple} {...(palette ? { palette } : {})} />
  ) : picked?.kind === 'planet' && !searching ? (
    <PlanetCard
      session={session}
      place={picked}
      system={places.find((place) => place.id === picked.parentId)?.label}
      countries={index.regions.get(picked.id)?.length ?? 0}
      hereRegion={hereRegionName(index, state.youWereHere, picked.id)}
    />
  ) : picked?.kind === 'system' && !searching ? (
    <SystemCard session={session} place={picked} star={voyage} />
  ) : dustNote && view.kind === 'universe' && state.dust.cues.length > 0 ? (
    <DustNote onClose={() => setDustNote(false)} />
  ) : null;
  const bottomInset = wide ? spacing[5] : layout.tabBarSlot + insets.bottom;
  const openCollection = () => session.showOverlay('collection');
  // A system's Reels and Scrolls (#697): the way in from a system, with or without a planet. Only on the person's own map.
  const findsOf = (shown: UniverseView) => (!visitor && scope && shown.kind === 'system' ? shown.system : undefined);
  const findsTarget = state.overlay === 'finds' && state.findsFor ? index.byId.get(state.findsFor) : undefined;
  const findsSystem = !visitor && findsTarget?.kind === 'system' ? findsTarget : undefined;
  const findsSheet =
    findsSystem && scope ? (
      <SystemFindsSheet
        scope={scope}
        systemId={findsSystem.objectId}
        systemName={findsSystem.label}
        onClose={() => session.showOverlay(null)}
      />
    ) : null;
  const sheet =
    !visitor && state.overlay === 'collection' ? (
      <CollectionSheet
        view={collection}
        onClose={() => session.showOverlay(null)}
        onPlanet={(planetId) => void session.focus(planetId)}
      />
    ) : (
      findsSheet
    );
  const collectionPanel = visitor ? null : (
    <CollectionSection view={collection} onPlanet={(planetId) => void session.focus(planetId)} />
  );

  // The landmark card (D-089, D-319). On the desktop the panel lists the collection, so the map carries none, and a card or
  // the list in front of it takes its place. It is one line wherever a long card would reach the picture: on a globe (under
  // Back, above the globe, clear of its name and hint, which fill the lower half) and on a short screen, where a full card
  // would reach the sun.
  const landmarkAllowed = !visitor && !wide && !card && !sheet && !searching && !atOuter;
  const onGlobe = (shown: UniverseView) => shown.kind === 'planet' && !shown.landed && !simple;
  // See it and the close button both put the large card away for this landmark (#694). See it then shows the landmark
  // where it stands: its planet's globe, which paints the pennant. A landmark that waits has no place, so the list says so.
  const [newest] = collection.rows;
  const seen = newest !== undefined && state.seenLandmark === newest.id;
  // The button pressed is gone once the card folds, so keyboard and screen-reader focus moves to the pill that replaced it.
  const focusLandmarkPill = () => {
    if (Platform.OS !== 'web') return;
    requestAnimationFrame(() =>
      (surface.current as unknown as HTMLElement | null)
        ?.querySelector<HTMLElement>('[data-testid="universe-landmark-chip"]')
        ?.focus(),
    );
  };
  const dismissLandmark = () => {
    if (newest) session.seeLandmark(newest.id);
    focusLandmarkPill();
  };
  const seeLandmark = () => {
    if (newest) session.seeLandmark(newest.id);
    if (newest?.planet && session.focus(newest.planet.id)) return focusLandmarkPill();
    openCollection();
  };
  const landmarkCardOf = (folded: boolean): ReactNode => (
    <LandmarkCard
      view={collection}
      folded={folded}
      seen={seen}
      onList={openCollection}
      onSee={seeLandmark}
      onDismiss={dismissLandmark}
    />
  );
  const landmarkOf = (shown: UniverseView): ReactNode =>
    landmarkAllowed && !onGlobe(shown)
      ? landmarkCardOf(shown.kind === 'planet' || windowHeight < FULL_CARD_MIN_HEIGHT)
      : null;
  const globeLandmarkOf = (shown: UniverseView): ReactNode =>
    landmarkAllowed && onGlobe(shown) ? landmarkCardOf(true) : null;

  // The new look's mono lines (Round 7.3). Real counts only, never what is left; a friend's whole universe has none.
  const starLineOf = (shown: UniverseView): string | undefined =>
    shown.kind === 'system'
      ? starLine({
          planets: planetsShown(index, shown.system.objectId, held),
          ...(stationsOfOwn
            ? { rooms: stationsOfOwn.filter((s) => s.placement.systemId === shown.system.objectId).length }
            : {}),
          quiet: !visitor && state.lately && isQuiet(shown.system),
        })
      : undefined;
  const universeLineOf = (shown: UniverseView): string | undefined =>
    shown.kind === 'universe' && !visitor && !atOuter
      ? hasWeb && !atWeb
        ? FIRST_STARS_LINE
        : universeLine(starsShown(index, held))
      : undefined;
  const headerOf = (shown: UniverseView): ReactNode =>
    searching && !wide ? (
      <UniverseSearchPanel
        session={session}
        {...(visitor ? { owner: visitor.ownerName } : {})}
        {...(stationsOfOwn ? { stations: stationsOfOwn } : {})}
        {...(onStation ? { onStation } : {})}
        {...(voyage ? { onLit: keepLit, closeOnEscape: true, star: true } : {})}
      />
    ) : (
      <View style={styles.headerStack}>
        {voyage && visitor && shown.kind === 'universe' ? (
          <Text variant="heading" heading={2} color={space.label} testID="visit-heading">
            {`${visitor.ownerName}’s universe`}
          </Text>
        ) : null}
        <UniverseHeader
          session={session}
          state={state}
          view={shown}
          hasPlaces={places.length > 0 || state.dust.cues.length > 0}
          onSearch={desktopTools ? () => session.showOverlay('outline') : openSearch}
          {...(desktopTools ? { onSettings: () => session.showOverlay('settings') } : {})}
          {...(visitor ? { visitor: { ownerName: visitor.ownerName } } : {})}
          {...(systemFacts ? { systemFacts } : {})}
          {...(voyage ? { starLine: starLineOf(shown), universeLine: universeLineOf(shown) } : {})}
          desktop={wide}
          voyage={voyage}
          {...(atOuter
            ? {
                outer: {
                  line: friendsLine(outerFriends.friends.length, outerFriends.status),
                  onLeave: outer.store.down,
                },
              }
            : {})}
          {...(starBackName !== undefined && shown.kind === 'system' ? { starBack: starBackName } : {})}
          {...(galaxyHeaderOf(shown) === undefined ? {} : { galaxy: galaxyHeaderOf(shown)! })}
          {...(groupStop !== null && groupsRead !== null && outer !== null && shown.kind === 'universe'
            ? {
                group: {
                  name: nameOfGroup(groupsRead.groups, groupStop.id) ?? '',
                  level: groupStop.level,
                  // A cluster goes out to its supercluster; a supercluster to the web, the universe as a whole.
                  backLabel:
                    outwardOfGroup(groupsRead.groups, groupStop) === null
                      ? OWN_UNIVERSE_NAME
                      : (nameOfGroup(groupsRead.groups, superclusterOfGroup(groupsRead.groups, groupStop).id) ??
                        OWN_UNIVERSE_NAME),
                  onBack: () => {
                    const above = outwardOfGroup(groupsRead.groups, groupStop);
                    if (above === null) outer.store.enterWeb();
                    else outer.store.enterGroup(above);
                  },
                },
              }
            : {})}
        />
        {desktopTools ? null : controls}
        {globeLandmarkOf(shown)}
      </View>
    );
  const header = headerOf(view);

  // The name and hint stand under the globe, and never reach the chips below it: on a short screen they are set smaller, and
  // when even that does not leave room they stand on the chips (D-392).
  const captionRoom = stageSize.height * (1 - CAPTION_TOP_SHARE) - bottomStackHeight;
  const compactCaption = bottomStackHeight > 0 && captionRoom < CAPTION_FULL_ROOM;
  // The new look's globe is larger than the old one's: its caption stands under it (the prototype's rule), where the chips
  // leave room. On a short phone they do not: the caption then stands on the chips as ever and still meets the globe.
  const usualCaptionTop = Math.max(
    stageSize.height * CAPTION_TOP_SHARE,
    voyage && !wide ? captionBelowGlobe(stageSize) : 0,
  );
  const captionTop = Math.min(usualCaptionTop, stageSize.height - bottomStackHeight - CAPTION_GAP - captionHeight);
  // The level rail stands at the right edge, a third of the way down: on a short or narrow phone its current stop's name ("PLANET")
  // would meet the end of a long title. The title is measured, and made to stop short of whatever mark reaches its lines.
  const titleClear =
    voyage && titleBox !== null && captionHeight > 0
      ? railClearance(
          railBoxes(
            railOf('planet', {
              otherUniverses: outer !== null,
              ground: !visitor,
              web: hasWeb,
              groups: hasWeb && groupsRead !== null,
            }),
            stageSize,
            wide,
            sides.right,
          ),
          { top: captionTop + titleBox.y, bottom: captionTop + titleBox.y + titleBox.height },
          stageSize.width - spacing[6] - sides.right,
        )
      : 0;
  // On a short phone the chips can leave the caption no room under a globe of the usual size: the caption then stands on
  // them, and the camera holds the globe small enough to stay clear of it (`globeRadiusPx`), easing as the chips change.
  const captionRaised =
    voyage &&
    !wide &&
    view.kind === 'planet' &&
    !view.landed &&
    captionHeight > 0 &&
    captionTop < usualCaptionTop - 0.5;
  const globeBottom = captionRaised ? captionTop - CAPTION_BELOW_GLOBE : null;
  const room = useMemo(
    () =>
      voyage
        ? {
            top: topHeight,
            bottom: stageSize.height - bottomStackHeight,
            floor: wide ? 0 : bottomInset,
            globeRoom: globeBottom === null ? null : { top: topHeight, bottom: globeBottom },
          }
        : null,
    [voyage, topHeight, stageSize.height, bottomStackHeight, wide, bottomInset, globeBottom],
  );
  // A topic of a galaxy is one of its stars, with no globe to name and no ground to land on: the header says where you are.
  const inGalaxyStar = (shown: UniverseView): boolean =>
    shown.kind === 'planet' && galaxies !== null && galaxies.has(shown.planet.parentId);
  const captionOf = (shown: UniverseView): ReactNode =>
    shown.kind === 'planet' && !shown.landed && !simple && !inGalaxyStar(shown) ? (
      <View
        style={[
          styles.caption,
          { left: spacing[6] + sides.left, right: spacing[6] + sides.right },
          compactCaption ? styles.captionCompact : null,
          captionHeight > 0 ? { top: captionTop } : voyage && !wide ? { top: usualCaptionTop } : null,
        ]}
        pointerEvents="none"
        onLayout={(event) => setCaptionHeight(event.nativeEvent.layout.height)}
      >
        <Text variant="label" color={space.label2}>
          {`A planet in ${index.byId.get(shown.planet.parentId)?.label ?? 'your universe'}`}
        </Text>
        <View
          style={titleClear > 0 ? { marginRight: titleClear } : null}
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            setTitleBox((was) => (was !== null && was.y === y && was.height === height ? was : { y, height }));
          }}
        >
          <Text
            variant="displayL"
            heading={1}
            color={space.label}
            style={compactCaption ? styles.captionTitleCompact : styles.captionTitle}
          >
            {shown.planet.label}
          </Text>
        </View>
        {shown.planet.truthStatus === 'hypothetical' ? <Tag label="Hypothetical" variant="hypothetical" /> : null}
        <View style={compactCaption ? styles.globeHintCompact : styles.globeHint}>
          {voyage ? null : (
            <View style={compactCaption ? styles.hintMarkCompact : styles.hintMark} aria-hidden>
              <Text variant="meta" color={HINT_COLOUR}>
                ↔
              </Text>
            </View>
          )}
          <Text variant="uiS" color={voyage ? VOYAGE_HINT_COLOUR : HINT_COLOUR}>
            {visitor ? 'Drag to rotate' : 'Drag to rotate · tap to land'}
          </Text>
        </View>
      </View>
    ) : null;
  const caption = captionOf(view);

  // The ship is parked at the planet of the last place (D-080): the chip returns there, naming the planet.
  const returnTo = returnTarget(index, state.lastPlace);
  // Routes the Cartographer drew between planets of one system, shown as a chip, never as a line (D-074).
  const routesOf = (shown: UniverseView) =>
    shown.kind === 'planet' && !shown.selectedRegion
      ? index.routes.flatMap((route) => {
          const otherId =
            route.fromObjectId === shown.planet.objectId
              ? route.toObjectId
              : route.toObjectId === shown.planet.objectId
                ? route.fromObjectId
                : undefined;
          const other = otherId ? index.byId.get(otherId) : undefined;
          return other ? [{ route, other }] : [];
        })
      : [];
  // The map as it ships offers the way back from the whole universe only. The new look offers it wherever the ship is
  // parked somewhere other than the place in view (the prototype's "Return to"), never for where you already are, and
  // never at the star of the parked planet: Back from a planet lands there, and must not offer the planet at once.
  const showsReturn = (shown: UniverseView, target: ReturnTarget): boolean => {
    if (target.id === state.focusId) return false;
    if (!voyage) return shown.kind === 'universe';
    return returnOffered(shown, target);
  };
  // A ship let go in empty sky is offered back: the ghost chip, shown only while it is loose.
  const recentreChip =
    shipHandle !== null && shipLoose ? (
      <SpaceChip
        testID="universe-recentre"
        glass
        label="Recentre"
        accessibilityLabel="Recentre the ship"
        onPress={() => setRecentreRun((run) => run + 1)}
      />
    ) : null;
  // "Your ship": where it last landed, when that place is still on the map, and the way back there.
  const landedAt = lastLandedLabel(state.lastPlace, places);
  // "While you were away": the new look's card for a return after two weeks or more, on your own universe in 3D only.
  const awayCard = useAwayCard({
    scope: own ? scope : undefined,
    index,
    allowed: own && !simple && !emptySky,
    atUniverse: view.kind === 'universe',
    clear: !card && !sheet && !searching && !atOuter && !panel && !settings,
    carryOnTo: returnTo && returnTo.id !== state.focusId ? returnTo.id : undefined,
    onCarryOn: (placeId) => void session.focus(placeId),
    onClosed: () => focusStage(),
  });
  const openFriendCard = (handle: string) => {
    if (outer === null) return;
    // A friend the list does not hold (the read is changing) has no name to show: the tap is the visit, as it was.
    if (outerFriends.friends.some((friend) => friend.handle === handle)) setFriendCard(handle);
    else outer.onFriend(handle);
  };
  const closeFriendCard = (restoreTo?: string) => {
    setFriendCard(null);
    if (restoreTo !== undefined) focusInSurface(`outer-friend-${restoreTo}`);
  };
  const friendSheet =
    outer !== null && cardFriend !== undefined ? (
      <FriendSheet
        name={cardFriend.name}
        onVisit={() => {
          setFriendCard(null);
          outer.onFriend(cardFriend.handle);
        }}
        onClose={() => closeFriendCard(cardFriend.handle)}
      />
    ) : null;
  const shipSheet =
    shipHandle !== null && shipSheetOpen && !card && !sheet && !searching && awayCard === null && !friendSheet ? (
      <ShipSheet
        place={landedAt}
        onGoBack={() => {
          // Already at the place it last landed: there is nowhere to go, and the sheet only closes.
          session.focusLast();
          setShipSheetAt(null);
        }}
        onClose={() => {
          setShipSheetAt(null);
          // The keyboard goes back to the stage, where the ship is (and where `Y` opened the sheet).
          focusStage();
        }}
      />
    ) : null;
  // Back and Escape at the web stop put the ship's sheet away before they leave the stop (the screen asks, `voyage/over-stop.ts`).
  const overStop = useContext(OverStopContext);
  useEffect(() => {
    if (overStop === null) return;
    overStop.set(() => {
      if (shipSheet === null) return false;
      setShipSheetAt(null);
      focusStage();
      return true;
    });
    return () => overStop.set(null);
  });
  // The black hole's card (#928): it is the heart of a galaxy, so it is open exactly while the person is there, in the stack of
  // sheets above the chips, and closing it goes back out to the galaxy.
  const heartCard =
    outer !== null &&
    galaxies !== null &&
    outerState.heart &&
    view.kind === 'system' &&
    galaxies.has(view.system.objectId) &&
    !card &&
    !sheet &&
    !searching &&
    !fall.running ? (
      // The catalogue's question for the hole has no client read yet (D-490): the card says what the hole is without one.
      <HoleCard
        name={view.system.label}
        question={null}
        inStack
        onClose={outer.store.leaveHeart}
        {...(fallDoor !== null && fall.ready ? { onFall: fallDoor.begin } : {})}
      />
    ) : null;
  const chipsOf = (shown: UniverseView): ReactNode =>
    // Past the rim there is one chip, the way to every friend: nothing of your own universe is a place to go from here.
    atOuter && shown.kind === 'universe' ? (
      friendSheet ? null : (
        <View style={styles.chips}>
          {recentreChip}
          <AllFriendsChip
            count={outerFriends.friends.length}
            status={outerFriends.status}
            complete={outerFriends.complete}
            onPress={outer.store.openList}
          />
        </View>
      )
    ) : !card && !sheet && !searching && !shipSheet && !heartCard && awayCard === null && !fall.running ? (
      <View style={styles.chips}>
        {voyage && shown.kind === 'universe' ? commonOf?.chip : null}
        {mapOffered && shown.kind === 'planet' && shown.landed ? (
          <SpaceChip
            testID="universe-map-open"
            variant="solid"
            label={`Map of ${shown.planet.label}`}
            onPress={openMap}
          />
        ) : null}
        {returnTo && showsReturn(shown, returnTo) ? (
          <SpaceChip
            testID="universe-return"
            variant="solid"
            icon="arrowRight"
            label={`Return to ${returnTo.label}`}
            onPress={() => session.focus(returnTo.id)}
          />
        ) : null}
        {recentreChip}
        {findsOf(shown) ? (
          <SpaceChip
            testID="universe-system-finds-open"
            variant="solid"
            icon="play"
            label="Watch or read"
            accessibilityLabel={`Watch or read in ${findsOf(shown)!.label}`}
            onPress={() => session.showFinds(findsOf(shown)!.objectId)}
          />
        ) : null}
        {routesOf(shown).map(({ route, other }) => (
          <SpaceChip
            key={route.id}
            testID={`universe-route-${route.id}`}
            variant="solid"
            label={`Route to ${other.label}`}
            trailingIcon="forward"
            onPress={() => session.travel(route.id)}
          />
        ))}
        {!wide && places.length > 0 ? (
          <SpaceChip
            testID="universe-list"
            icon="list"
            glass={voyage}
            label="List view"
            onPress={() => session.showOverlay('outline')}
          />
        ) : null}
      </View>
    ) : null;
  const chips = chipsOf(view);
  const landmarkCard = landmarkOf(view);
  // The screen being left stays on screen, fading, under the destination's chrome as it rises (design: "Rules for all of them").
  const leaving = step?.from;

  const chipsSlot = (
    <ChromeSlot
      player={animation.player}
      now={chips}
      was={chrome?.chipsOut && leaving ? chipsOf(leaving) : undefined}
      into={chrome?.chipsIn}
      out={chrome?.chipsOut}
    />
  );

  const stage = simple ? (
    <View style={styles.stageHost}>
      <SimpleUniverse
        session={session}
        state={state}
        index={index}
        looks={looks}
        {...(stationsOfOwn ? { stations: stationsOfOwn } : {})}
        {...(visitor ? { owner: visitor.ownerName } : {})}
        top={insets.top + spacing[3]}
        bottom={bottomInset + (card ? 200 : 0)}
        banner={
          controls || visitor?.bar || status || notice ? (
            <>
              {controls}
              {visitor?.bar}
              {status ? <Tag label={status} variant="onDark" /> : null}
              {notice}
              {visitor?.footer}
            </>
          ) : undefined
        }
        onSearch={openSearch}
        {...(onStation ? { onStation } : {})}
        {...(simpleOn && !wide ? { onTurnOff: () => turnSimple(false) } : {})}
        {...(searching && !wide ? { searchPanel: header } : {})}
        {...(card ? { card } : findsSheet ? { card: findsSheet } : {})}
        {...(collectionPanel ? { collection: collectionPanel } : {})}
        {...(refusedPlanetId !== null && !simpleDrawing && view.kind === 'planet'
          ? { forcedPlanetId: refusedPlanetId }
          : {})}
      />
    </View>
  ) : (
    <View style={styles.stageHost}>
      <UniverseBackdrop glow={false} />
      {/* The dial takes the place of the map while it is open, so nothing under it can be reached. */}
      {dialOpen ? (
        <OrbitDial
          session={session}
          state={state}
          index={index}
          looks={looks}
          {...(stationsOfOwn ? { stations: stationsOfOwn } : {})}
          {...(visitor ? { owner: visitor.ownerName } : {})}
          top={insets.top + spacing[3]}
          bottom={bottomInset}
          onSimple={() => turnSimple(true)}
          star={voyage}
        />
      ) : (
        <>
          <StageRoomContext value={room}>
            <KeyScopeContext value={surface}>
              <ShipHandleContext.Provider value={shipHandle}>
                <UniverseStage
                  session={session}
                  state={state}
                  index={index}
                  landmarksByPlanet={collection.byPlanet}
                  {...(regionCard && !panel && cardTopInStack !== undefined
                    ? { coveredBottom: bottomStackHeight - cardTopInStack }
                    : {})}
                  onSearch={openSearch}
                  onDust={() => setDustNote(true)}
                  stations={stations}
                  onStation={onStation}
                  visitor={visitor !== undefined}
                  onRefused={setRefusedPlanetId}
                  onUnavailable={setUnavailable}
                  pickPlanets={wide && visitor === undefined}
                  animation={animation}
                  onSize={setStageSize}
                  voyage={voyage}
                  desktop={wide}
                  {...(mapOffered ? { onMap: openMap } : {})}
                  mapOpen={mapOpen}
                  {...(searchAnswer ? { search: searchAnswer } : {})}
                  {...(outer !== null
                    ? { outerStop: outer.store, hasWeb, outerFriends, onFriend: openFriendCard }
                    : {})}
                  {...(outer !== null && scope !== undefined ? { momentScope: scope } : {})}
                />
              </ShipHandleContext.Provider>
            </KeyScopeContext>
          </StageRoomContext>
          {/* A tap outside a friend's card puts it away. Out of the tab order and of assistive technology: Escape and Close do
          the same, and the card holds the keyboard. */}
          {friendSheet ? (
            <Pressable
              testID="outer-friend-scrim"
              style={StyleSheet.absoluteFill}
              focusable={false}
              tabIndex={-1}
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              onPress={() => closeFriendCard(cardFriend?.handle)}
            />
          ) : null}
          {/* The empty universe's core and sparks, over the sky and under the header and the rest of the chrome. */}
          {emptySky && !simple ? (
            <EmptySky
              reducedMotion={state.reducedMotion}
              bottomInset={bottomInset}
              hidden={atOuter}
              stirring={state.dust.cues.length > 0}
              quiet={card !== null || shipSheet !== null}
              onSparkOpen={() => setShipSheetAt(null)}
            />
          ) : null}
          {/* The new look's stage dims the sky itself, so the matched systems can shine through the dim. */}
          {searching && !wide && !voyage ? (
            <View pointerEvents="none" testID="universe-search-dim" style={styles.searchDim} />
          ) : null}
          {mapOpen ? null : (
            <View
              pointerEvents="box-none"
              style={[
                styles.top,
                {
                  paddingTop: insets.top + spacing[3],
                  paddingLeft: layout.topControlsInset + sides.left,
                  paddingRight: layout.topControlsInset + sides.right,
                },
              ]}
              // Measured for the new look's stage only: the shipping look renders exactly as it always has.
              {...(voyage
                ? { onLayout: (event: LayoutChangeEvent) => setTopHeight(event.nativeEvent.layout.height) }
                : {})}
            >
              {visitor?.bar}
              <ChromeSlot
                player={animation.player}
                now={header}
                was={chrome?.headerOut && leaving ? headerOf(leaving) : undefined}
                into={chrome?.headerIn}
                out={chrome?.headerOut}
              />
              {status ? (
                <View style={styles.status}>
                  <Tag label={status} variant="onDark" />
                </View>
              ) : null}
              {/* The new look's readout stands in the column under the header, so it covers none of it at any size. */}
              {voyage ? <FrameRateFigure /> : null}
            </View>
          )}
          <ChromeSlot
            player={animation.player}
            now={caption}
            was={chrome?.captionOut && leaving ? captionOf(leaving) : undefined}
            into={chrome?.captionIn}
            out={chrome?.captionOut}
            fill
          />
          {mapOpen || fall.running ? null : (
            <View
              pointerEvents="box-none"
              style={[
                styles.bottom,
                {
                  paddingBottom: bottomInset,
                  paddingLeft: layout.topControlsInset + sides.left,
                  paddingRight: layout.topControlsInset + sides.right,
                },
              ]}
              onLayout={(event) => setBottomStackHeight(event.nativeEvent.layout.height)}
            >
              {view.kind === 'system' && state.lately && isDormant(index, view.system.objectId) ? (
                <DormantNote session={session} index={index} systemId={view.system.objectId} />
              ) : null}
              {/* Past the rim the field takes the room: the notice is about your own map, and would stand on the friends. */}
              {atOuter ? null : notice}
              {sheet}
              {panel || settings || !card ? null : (
                <View onLayout={(event) => setCardTopInStack(event.nativeEvent.layout.y)}>{card}</View>
              )}
              {visitor?.footer}
              {shipSheet}
              {heartCard}
              {friendSheet}
              {awayCard}
              <ChromeSlot
                player={animation.player}
                now={landmarkCard}
                was={chrome?.chipsOut && leaving ? landmarkOf(leaving) : undefined}
                into={chrome?.chipsIn}
                out={chrome?.chipsOut}
              />
              {/* The new look's note line stands over the chips, one line, and takes no room while it has nothing to say. */}
              {voyage ? (
                <View pointerEvents="box-none">
                  <NoteLine reducedMotion={state.reducedMotion} owner={visitor ? 'visit' : 'own'} />
                  {chipsSlot}
                </View>
              ) : (
                chipsSlot
              )}
            </View>
          )}
          {/* The search card opens over the same corner; the keys + and - still zoom while it is open. The new look has
          no zoom to drive: `+` and `-` move one stop, which the wheel, the names and Back do as well. */}
          {wide && !voyage && !globe && !searching ? (
            <View pointerEvents="box-none" testID="universe-zoom" style={styles.zoomControls}>
              <IconButton
                icon="plus"
                label="Zoom in"
                variant="onSpace"
                onPress={() => session.camera({ ...state.frame, scale: state.frame.scale * 1.25 })}
              />
              <IconButton
                icon="minus"
                label="Zoom out"
                variant="onSpace"
                onPress={() => session.camera({ ...state.frame, scale: state.frame.scale / 1.25 })}
              />
            </View>
          ) : null}
          {wide && !mapOpen && !emptySky && !fall.running ? (
            <KeyHints
              globe={globe}
              voyage={voyage}
              map={mapOffered}
              outer={atOuter}
              oneStop={hasWeb}
              ownShip={shipHandle !== null}
              play={
                !voyage || shipHandle === null
                  ? null
                  : view.kind === 'system'
                    ? // A galaxy's sun fell into its black hole: there is no sun to move.
                      galaxies?.has(view.system.objectId) === true
                      ? null
                      : 'star'
                    : view.kind === 'universe' && !atOuter && !atWeb && groupStop?.level !== 'supercluster'
                      ? 'dust'
                      : null
              }
            />
          ) : null}
          {mapOpen && mapPlanet ? (
            <View style={StyleSheet.absoluteFill} testID="universe-maps">
              {regionOfMap ? (
                <RegionMapScreen
                  session={session}
                  planet={mapPlanet}
                  regions={mapRegions}
                  looks={mapLooks}
                  region={regionOfMap}
                  hereId={state.youWereHere}
                  preview={state.regionPreview}
                  cameFromMap={state.mapBehind === true}
                  onBack={backOfMap}
                  onRefreshPreview={session.refreshRegionPreview}
                  onOpen={session.openRegion}
                  restoreFocusTo="universe-map-open"
                  isLive={sessionLive}
                />
              ) : (
                <PlanetMapScreen
                  session={session}
                  planet={mapPlanet}
                  systemLabel={index.byId.get(mapPlanet.parentId)?.label}
                  regions={mapRegions}
                  looks={mapLooks}
                  hereId={state.youWereHere}
                  onBack={backOfMap}
                  onChooseRegion={chooseRegion}
                />
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  // No 3D to draw the empty sky on: the plain empty screen, as the new look's switch being off would show.
  if (emptySky && simpleDrawing) return <>{emptySky.fallback}</>;
  return (
    <View ref={surface} style={styles.ground} testID="universe-screen" role="main">
      {stage}
      {panel ? (
        <UniversePanel
          session={session}
          state={state}
          index={index}
          {...(stationsOfOwn ? { stations: stationsOfOwn } : {})}
          {...(visitor ? { owner: visitor.ownerName } : {})}
          card={card}
          collection={collectionPanel}
          star={voyage}
          {...(onStation ? { onStation } : {})}
        />
      ) : null}
      {/* The list of every friend stands outside the stage, whose wheel and touches would keep it from scrolling. */}
      {outer !== null ? (
        <AllFriendsSheet
          visible={outerState.listOpen}
          friends={outerFriends.friends}
          status={outerFriends.status}
          complete={outerFriends.complete}
          onClose={outer.store.closeList}
          onCross={outer.onFriend}
          onRetry={outerFriends.retry}
        />
      ) : null}
      {settings ? (
        <UniverseSettings
          session={session}
          state={state}
          simple={simpleOn}
          visitor={visitor !== undefined}
          latelyChip={desktopTools && !simple}
          onSimple={turnSimple}
        />
      ) : null}
    </View>
  );
}

/**
 * A piece of chrome and, while an animation plays, the one it replaces: the old one stays on screen
 * fading out, drawn over the same place, while the new one rises in. Outside an animation it is just
 * the piece, so nothing inside it is ever mounted again when an animation starts or ends.
 */
function ChromeSlot({
  player,
  now,
  was,
  into,
  out,
  fill = false,
}: {
  readonly player: AnimationPlayer;
  readonly now: ReactNode;
  readonly was: ReactNode | undefined;
  readonly into: ((t: number) => Rising) | undefined;
  readonly out: ((t: number) => Rising) | undefined;
  /** The piece positions itself against the whole stage (the globe's title). */
  readonly fill?: boolean;
}) {
  return (
    <View pointerEvents="box-none" style={fill ? StyleSheet.absoluteFill : undefined}>
      <Reveal player={player} rising={into} {...(fill ? { style: StyleSheet.absoluteFill } : {})}>
        {now}
      </Reveal>
      {was === undefined ? null : (
        <Reveal player={player} rising={out} style={styles.leaving} inert>
          {was}
        </Reveal>
      )}
    </View>
  );
}

/** The name of the region the person left from, when it is on this planet. */
function hereRegionName(index: UniverseIndex, hereRegionId: string | null, planetId: string): string | undefined {
  const region = hereRegionId ? index.byId.get(hereRegionId) : undefined;
  return region?.parentId === planetId ? region.label : undefined;
}

/** The formed regions of a planet, the same list between renders until the index changes. */
function useFormedRegions(index: UniverseIndex, planetId: string | undefined): readonly SceneDescriptor[] {
  return useMemo(
    () => (planetId === undefined ? NO_REGIONS : (index.regions.get(planetId) ?? NO_REGIONS)),
    [index, planetId],
  );
}

/** What a planet in view is drawn from, and its colours; worked out again only when the planet or the reads change. */
function usePlanetPlan(
  planet: SceneDescriptor | undefined,
  index: UniverseIndex,
  looks: readonly SceneLook[] | undefined,
) {
  const plan = useMemo(
    () => (planet ? planPlanet(planet, index.regions.get(planet.objectId) ?? [], looksById(looks)) : undefined),
    [planet, index, looks],
  );
  const palette = useMemo(() => (plan ? paletteOf(plan.spec.type, plan.look?.hueShift ?? 0) : undefined), [plan]);
  return { plan, palette };
}

/** Every planet of the system is quiet: say so kindly and offer a way back in. */
function isDormant(index: UniverseIndex, systemId: string): boolean {
  const planets = index.planets.get(systemId) ?? [];
  return planets.length > 0 && planets.every(isQuiet);
}

function DormantNote({
  session,
  index,
  systemId,
}: {
  session: UniverseMapSession;
  index: UniverseIndex;
  systemId: string;
}) {
  const first = (index.planets.get(systemId) ?? [])[0];
  return (
    <View style={styles.dormant}>
      <Text variant="body" color={space.label}>
        Quiet for a while. Pick up anywhere.
      </Text>
      {first ? (
        <SpaceChip variant="solid" label={`Open ${first.label}`} onPress={() => session.focus(first.objectId)} />
      ) : null}
    </View>
  );
}

/** What dust means, in one calm sentence: no topic, no count, no promise (U01 "Emerging"). */
function DustNote({ onClose }: { onClose: () => void }) {
  return (
    <View testID="universe-dust-note" style={styles.dustNote} role="status">
      <Text variant="bodyS" style={styles.dustText}>
        Recent explorations are gathering here.
      </Text>
      <IconButton icon="close" label="Close note" variant="plain" onPress={onClose} />
    </View>
  );
}

function KeyHints({
  globe,
  voyage,
  map,
  outer,
  oneStop,
  ownShip,
  play,
}: {
  globe: boolean;
  voyage: boolean;
  map: boolean;
  outer: boolean;
  /** Past the rim, + and Esc come down one stop (to the web) rather than all the way to your universe. */
  oneStop: boolean;
  /** Your own ship, whose sheet `Y` opens; a friend's Universe has none. */
  ownShip: boolean;
  /** The play's keys that work here, in your own Universe (`voyage/play/`): at a star all three, where dust floats only T. */
  play: 'star' | 'dust' | null;
}) {
  const hint = (keys: string, action: string) => (
    <View key={action} style={styles.hint}>
      <Text variant="metaS" color={space.label} style={styles.key}>
        {keys}
      </Text>
      <Text variant="meta" color={space.label2}>
        {action}
      </Text>
    </View>
  );
  // The new look: arrows turn, + and - move one stop (at every stop: from a globe + lands), and the ship is dragged. A
  // column, not the prototype's one line: that line is wider than the room beside the notice on a 1024 px desktop.
  if (voyage && outer)
    return (
      <View pointerEvents="none" style={[styles.hints, styles.voyageHints]} testID="universe-key-hints">
        {hint('← → ↑ ↓', 'look round')}
        {hint('+', oneStop ? 'back one stop' : 'back to your universe')}
        {hint('Esc', oneStop ? 'back one stop' : 'back to your universe')}
      </View>
    );
  if (voyage)
    return (
      <View pointerEvents="none" style={[styles.hints, styles.voyageHints]} testID="universe-key-hints">
        <Text variant="meta" color={space.label2}>
          Drag turns
        </Text>
        <Text variant="meta" color={space.label2}>
          Drag your ship to fly
        </Text>
        {hint('← → ↑ ↓', 'turn')}
        {hint('W A S D', 'fly the ship')}
        {ownShip ? hint('Y', 'your ship') : null}
        {play === 'star' ? hint('I J K L', 'move the sun') : null}
        {play === 'star' ? hint('P', 'pull a planet') : null}
        {play !== null ? hint('T', 'stir the dust') : null}
        {hint('+ −', 'one stop')}
        {map ? hint('M', 'map of the planet') : null}
        {hint('/', 'search')}
        {hint('Esc', 'back up')}
      </View>
    );
  return (
    <View pointerEvents="none" style={styles.hints}>
      {hint('← → ↑ ↓', globe ? 'Turn' : 'Pan')}
      {globe ? null : hint('+ −', 'Zoom')}
      {hint('/', 'Search')}
      {hint('Esc', 'Back up a level')}
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: space.s0 },
  desktopControls: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  stageHost: { flex: 1, overflow: 'hidden' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: layout.topControlsInset, gap: spacing[2] },
  status: { alignItems: 'flex-end' },
  headerStack: { gap: spacing[3] },
  /** The map stays in view under the search card, dimmed (U08). */
  searchDim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,3,8,0.5)' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: layout.topControlsInset,
    gap: spacing[3],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], alignItems: 'center' },
  leaving: { position: 'absolute', left: 0, right: 0, top: 0 },
  caption: {
    position: 'absolute',
    left: spacing[6],
    right: spacing[6],
    top: `${CAPTION_TOP_SHARE * 100}%`,
    gap: spacing['1.5'],
  },
  captionTitle: { fontSize: 30, lineHeight: 34 },
  captionCompact: { gap: 2 },
  captionTitleCompact: { fontSize: 26, lineHeight: 28 },
  globeHint: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  globeHintCompact: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  hintMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintMarkCompact: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dustNote: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: content.paper,
    borderRadius: 18,
    paddingLeft: spacing[4],
    paddingRight: spacing[1],
  },
  dustText: { flexShrink: 1, paddingVertical: spacing[3] },
  dormant: { gap: spacing[2], alignItems: 'flex-start' },
  zoomControls: { position: 'absolute', top: 104, right: spacing[4], gap: spacing[2], zIndex: layer.mediaOverlay },
  /** Bottom right, clear of the chips that sit bottom left, and above the map's clouds. */
  hints: {
    position: 'absolute',
    right: spacing[6],
    bottom: spacing[5],
    flexDirection: 'row',
    gap: spacing[4],
    zIndex: layer.mediaOverlay,
  },
  /**
   * The new look's hints are a column in the bottom right corner, narrow enough to stand clear of the notice that is
   * centred above the chips on a 1024 px desktop. Their ground is light land, so they have a dark backing, as the
   * frame-rate readout has.
   */
  voyageHints: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    rowGap: spacing[1],
    bottom: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderRadius: radius.md,
    backgroundColor: 'rgba(2, 3, 8, 0.6)',
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  key: { paddingHorizontal: spacing[2], paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: space.edge },
});
