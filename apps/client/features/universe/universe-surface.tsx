import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NO_COLLECTION, type AccountScope } from '@knowscroll/client-core';
import type { RoomStation } from '@knowscroll/contracts';
import { layer, layout, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Tag, useDisplay } from '@knowscroll/ui';
import { KeyScopeContext } from './voyage/key-scope';
import { collectionViewOf } from './collection/collection-view';
import { OrbitDial } from './dial/orbit-dial';
import { FrameRateFigure } from './frame-rate/frame-rate-readout';
import { SimpleUniverse } from './simple/simple-universe';
import { EmptySky } from './empty-sky/empty-sky';
import { UniverseBackdrop } from './universe-backdrop';
import { useAwayCard } from './universe-away-card';
import { viewFor, type UniverseIndex } from './universe-layout';
import { UniversePanel, UniverseSettings } from './universe-panel';
import { UniverseStage } from './universe-stage';
import { useHeldPlaces } from './voyage/birth/held-places';
import { AllFriendsSheet } from './voyage/outer/all-friends-list';
import { NoteLine } from './voyage/note-line';
import { returnTarget } from './voyage/return-chip';
import { ShipHandleContext } from './voyage/ship-handle';
import { StageRoomContext } from './voyage/stage-room';
import { useSideInsets } from './voyage/use-side-insets';
import { looksOfState } from './space/space-model';
import type { UniverseMapSession, UniverseViewState } from './universe-session';
import { KeyHints } from './surface/key-hints';
import { ChromeSlot, useStageSteps } from './surface/stage-steps';
import { captionsOf } from './surface/surface-caption';
import { cardOf, DormantNote, isDormant } from './surface/surface-cards';
import { chipsRowsOf } from './surface/surface-chips';
import { desktopControlsOf, headersOf } from './surface/surface-header';
import { landmarksOf, sheetsOf } from './surface/surface-sheets';
import { useCaptionPlacement, useChromeHeights } from './surface/use-chrome-layout';
import { useDrawing, useDrawingFailures } from './surface/use-drawing';
import { useFocusAfterOverlay } from './surface/use-focus-after-overlay';
import { friendCardOf, useFriendsBeyond } from './surface/use-friends-beyond';
import { heartCardOf, useGalaxies } from './surface/use-galaxies';
import { usePlanetMaps } from './surface/use-planet-maps';
import { useSearchAnswer } from './surface/use-search-answer';
import { shipSheetOf, useShip, useShipSheetOverStop } from './surface/use-ship';
import { useSurfaceFocus } from './surface/use-surface-focus';
import { useUniverseNotes } from './surface/use-universe-notes';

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
  const beyond = useFriendsBeyond({ own, onFriend, scope, view });
  const { outer, outerState, atOuter, atWeb, outerFriends } = beyond;
  const places = session.places();
  const panel = wide && !emptySky && (state.overlay === 'outline' || state.overlay === 'search');
  const settings = wide && state.overlay === 'settings';
  const { surface, focusInSurface, focusStage } = useSurfaceFocus();
  const focused = places.find((place) => place.id === state.focusId);
  const picked = state.selectedId ? places.find((place) => place.id === state.selectedId) : undefined;
  // Landmarks, the Orbit and the next Part are the person's own: a friend's universe is given none (D-214).
  const collection = useMemo(
    () => collectionViewOf(visitor ? NO_COLLECTION : state.collection.collection, index),
    [visitor, state.collection.collection, index],
  );
  const [dustNote, setDustNote] = useState(false);
  const heights = useChromeHeights();
  const failures = useDrawingFailures();
  const searching = state.overlay === 'search' && !emptySky;
  const controls = desktopControlsOf({ wide, emptySky, session });
  const openSearch = () => session.showOverlay('search');
  // The new look on a desktop keeps the phone's tools in the header (#951, the owner's G7.3 answer): the search circle
  // opens Browse (its search and the whole list, as the Browse chip did), Lately is a chip, and Settings is the last of
  // them and keeps Simple drawing. The old look, and the plain lists of Simple drawing, keep the Browse and Settings chips.
  const desktopTools = wide && voyage;
  const inCommon = visitor?.inCommon;
  const { keepLit, searchAnswer } = useSearchAnswer({ voyage, searching, wide, view, inCommon });
  const looks = looksOfState(state);
  const { palette, simpleDrawing, simpleOn, simple, turnSimple } = useDrawing({
    failures,
    session,
    detail: state.detail,
    view,
    index,
    looks,
  });
  // Whether your Universe has a web stop is worked out here, once (your own, 3D drawn, a star on the map), and handed to the
  // stage: not read from the store the stage fills in an effect, so no frame of a mount says "All of it" for a stop that is
  // about to be "Your first stars".
  const hasWeb = outer !== null && !simpleDrawing && !emptySky && index.systems.length > 0;
  const read = useGalaxies({ hasWeb, view, index, state, outerState, visitor });
  const { groupsRead, groupStop, fall, galaxies } = read;
  useUniverseNotes({ own, session, state });
  const ship = useShip({ own, simple, state });
  const { shipHandle } = ship;
  const maps = usePlanetMaps({ session, state, index, view, looks, own, simple, surface });
  const { mapOffered, mapOpen, openMap } = maps;
  // With the maps drawn, a region's own map takes the place of its card; Simple drawing keeps the card.
  const regionCard = state.overlay === 'place' && focused?.kind === 'region' && !mapOpen ? focused : undefined;
  useFocusAfterOverlay({ surface, overlay: state.overlay, wide, mapOpen, desktopTools, simple });
  const { stageSize, setStageSize, animation, chrome, leaving } = useStageSteps({
    session,
    view,
    looks,
    reducedMotion: state.reducedMotion,
    simple,
    wide,
    voyage,
  });
  // A globe only turns: there is nothing to zoom.
  const globe = view.kind === 'planet' && !view.landed && !simple;
  const dialOpen = !wide && !simple && state.overlay === 'outline';
  const stationsOfOwn = visitor ? undefined : stations;
  const card = cardOf({
    session,
    state,
    index,
    view,
    places,
    picked,
    regionCard,
    simple,
    palette,
    searching,
    voyage,
    dustNote,
    setDustNote,
  });
  const bottomInset = wide ? spacing[5] : layout.tabBarSlot + insets.bottom;
  const { findsSheet, sheet, collectionPanel } = sheetsOf({ session, state, index, visitor, scope, collection });
  const { landmarkOf, globeLandmarkOf } = landmarksOf({
    session,
    collection,
    seenLandmark: state.seenLandmark,
    visitor,
    wide,
    card,
    sheet,
    searching,
    atOuter,
    simple,
    windowHeight,
    focusInSurface,
  });
  const headerOf = headersOf({
    session,
    state,
    index,
    view,
    places,
    visitor,
    stationsOfOwn,
    onStation,
    voyage,
    wide,
    held,
    searching,
    keepLit,
    desktopTools,
    openSearch,
    controls,
    hasWeb,
    beyond,
    read,
    globeLandmarkOf,
  });
  const header = headerOf(view);
  const placement = useCaptionPlacement({
    heights,
    stageSize,
    voyage,
    wide,
    view,
    rail: { otherUniverses: outer !== null, ground: !visitor, web: hasWeb, groups: hasWeb && groupsRead !== null },
    sidesRight: sides.right,
    bottomInset,
  });
  const captionOf = captionsOf({ index, visitor, voyage, wide, simple, sides, galaxies, heights, placement });
  const caption = captionOf(view);
  const { bottomStackHeight, setBottomStackHeight, setTopHeight, cardTopInStack, setCardTopInStack } = heights;

  // The ship is parked at the planet of the last place (D-080): the chip returns there, naming the planet.
  const returnTo = returnTarget(index, state.lastPlace);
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
  const { openFriendCard, friendSheet, friendScrim } = friendCardOf(beyond, focusInSurface);
  const shipSheet = shipSheetOf({
    ship,
    session,
    lastPlace: state.lastPlace,
    places,
    card,
    sheet,
    searching,
    awayCard,
    friendSheet,
    focusStage,
  });
  useShipSheetOverStop(shipSheet, ship.setShipSheetAt, focusStage);
  const heartCard = heartCardOf({ outer, outerState, read, view, card, sheet, searching });
  const chipsOf = chipsRowsOf({
    session,
    state,
    index,
    places,
    visitor,
    scope,
    voyage,
    wide,
    inCommon,
    beyond,
    friendSheet,
    card,
    sheet,
    searching,
    shipSheet,
    heartCard,
    awayCard,
    fallRunning: fall.running,
    mapOffered,
    openMap,
    returnTo,
    recentreChip: ship.recentreChip,
  });
  const chips = chipsOf(view);
  const landmarkCard = landmarkOf(view);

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
        {...(failures.refusedPlanetId !== null && !simpleDrawing && view.kind === 'planet'
          ? { forcedPlanetId: failures.refusedPlanetId }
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
          <StageRoomContext value={placement.room}>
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
                  onRefused={failures.setRefusedPlanetId}
                  onUnavailable={failures.setUnavailable}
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
          {friendScrim}
          {/* The empty universe's core and sparks, over the sky and under the header and the rest of the chrome. */}
          {emptySky && !simple ? (
            <EmptySky
              reducedMotion={state.reducedMotion}
              bottomInset={bottomInset}
              hidden={atOuter}
              stirring={state.dust.cues.length > 0}
              quiet={card !== null || shipSheet !== null}
              onSparkOpen={() => ship.setShipSheetAt(null)}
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
          {maps.mapScreens}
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

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: space.s0 },
  stageHost: { flex: 1, overflow: 'hidden' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: layout.topControlsInset, gap: spacing[2] },
  status: { alignItems: 'flex-end' },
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
  zoomControls: { position: 'absolute', top: 104, right: spacing[4], gap: spacing[2], zIndex: layer.mediaOverlay },
});
