import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope, UniverseSceneState } from '@knowscroll/client-core';
import { Button, Icon, printedSurface, Skeleton, Text, useDisplay } from '@knowscroll/ui';
import { space, spacing } from '@knowscroll/design-tokens';
import { useAccountScope } from '../../providers/account-scope';
import { roomHref } from '../rooms/room-links';
import { useRoomStationsOnMap } from '../rooms/use-room-stations';
import { ScreenFrame } from '../shell/screen-frame';
import { useDocumentTitle } from '../../platform/document-title';
import { FirstOpenGate } from './animation/first-open';
import { HOME_FALL_SCALE, homeFallRequested, subscribeHomeFall } from './crossing/home-fall';
import { EmptyUniverseScreen } from './empty-universe-screen';
import { FormationNotice, FormationPresentation } from './formation-presentation';
import { lowMemoryDevice } from './space/low-memory-device';
import { SkyBackdrop } from './space/sky-backdrop';
import { indexUniverse } from './universe-layout';
import { descriptorsOf, routesOf, skyOf } from './universe-places';
import { FrameRateReadout } from './frame-rate/frame-rate-readout';
import { UniverseSurface } from './universe-surface';
import { useUniverseTrial } from './universe-trial';
import { atHeart, escapeOneStop, type GroupStop } from './voyage/ladder';
import { backStepOf, hasBackStep, type BackStep } from './voyage/groups/group-back';
import { groupInView, systemOfPlace, type GroupIndex } from './voyage/groups/group-view';
import { PlaceGroupsContext, useReadPlaceGroups } from './voyage/groups/use-place-groups';
import { FallInContext } from './voyage/fall-in';
import { createOuterStop, OuterStopContext, type OuterStop } from './voyage/outer/outer-stop';
import { createOverStop, OverStopContext, type OverStop } from './voyage/over-stop';
import { GalaxyMomentStopContext } from './voyage/galaxy/galaxy-moment-stage';
import { createSkyBirth, SkyBirthContext } from './voyage/birth/sky-birth';
import { useUniverseBack } from './use-universe-back';
import { useUniverseSession } from './use-universe-session';
import type { UniverseViewSession } from './universe-session';

/** A quiet, honest word over the map while it catches up; never a percentage or a count. */
function statusOf(state: ReturnType<typeof useUniverseSession>['state']): string | undefined {
  const { read } = state;
  if (read.status === 'empty') return undefined;
  if (read.status === 'loading' && read.snapshot) return 'Drawing…';
  if (read.status === 'lagging') return 'Drawing…';
  if (read.snapshot && read.status !== 'ready') return 'Last map shown';
  return undefined;
}

/**
 * Something the session's own Back and Escape close before they climb: a formation story, a sheet, a card or a pick. The
 * camera history is not one: it only remembers a place the person has left (Back from a star pushes the star), and a stop out
 * of a group is not a step back to it.
 */
function somethingOpen(session: UniverseViewSession): boolean {
  const { overlay, selectedId } = session.getState();
  return Boolean(session.formation.getState().fact) || overlay !== null || selectedId !== null;
}

/** Where the person's groups stand for Back: the groups read and the group in view, or null where there are none. */
type GroupsAt = () => { readonly groups: GroupIndex; readonly inView: GroupStop } | null;

/**
 * The Back of the new look with an outer stop: the list of every friend first, then the stops above your universe a stop at
 * a time (the outer stop, then the web), then the session's own. With groups (#871) a cluster goes out to its supercluster
 * and a supercluster to the web, where Back ends (`voyage/groups/group-back.ts`). The
 * web's history marker (`use-universe-back.web.ts`) follows `canBack`, so browser Back leaves the stop too. With the
 * switch off none of this is made: the session is handed on as it is.
 */
function backWithOuter(
  session: UniverseViewSession,
  outer: OuterStop,
  groupsAt: GroupsAt,
  overStop: OverStop,
  galaxies: ReadonlySet<string> | null,
  momentStop: OverStop,
): UniverseViewSession {
  // The step Back takes now. A group stop is the whole universe's: at a star or below Back is the session's own.
  const stepOf = (): BackStep => {
    const at = session.getState().focusId === null ? groupsAt() : null;
    return backStepOf(outer.getState(), at?.groups ?? null, at?.inView ?? null, somethingOpen(session));
  };
  // One stop at a time: the list, then the outer stop down to the web (where there is one), then the web down to your stars.
  /** At the heart of a galaxy: the flag, and a galaxy in focus. */
  const heartHere = (): boolean => atHeart(outer.getState().heart, session.getState().focusId, galaxies);
  const stepBack = (): boolean => {
    // The moment a star becomes a galaxy goes to its end first: the galaxy is there already, so Back cancels nothing.
    if (momentStop.close()) return true;
    // The heart of a galaxy (its black hole) is a stop of the galaxy: Back comes out of it to the galaxy first.
    if (heartHere()) {
      outer.leaveHeart();
      return true;
    }
    // The web is reachable with the ship's sheet open over it, which the surface holds: it is put away before the stop is left.
    if (outer.getState().web && overStop.close()) return true;
    const step = stepOf();
    switch (step.kind) {
      case 'closeList':
        outer.closeList();
        return true;
      case 'down':
        outer.down();
        return true;
      case 'group':
        outer.enterGroup(step.group);
        return true;
      case 'web':
        outer.enterWeb();
        return true;
      case 'outer':
        outer.enter();
        return true;
      case 'none':
        return false;
    }
  };
  return {
    ...session,
    canBack: () => heartHere() || hasBackStep(stepOf()) || session.canBack(),
    back: () => stepBack() || session.back(),
    escape: () => stepBack() || escapeOneStop(session, galaxies),
    subscribe: (listener) => {
      const stopSession = session.subscribe(listener);
      const stopOuter = outer.subscribe(listener);
      return () => {
        stopSession();
        stopOuter();
      };
    },
  };
}

export function SignedInUniverse({ scope }: { scope: AccountScope }) {
  const { reducedMotion, breakpoint } = useDisplay(),
    { session, state } = useUniverseSession(scope, reducedMotion),
    router = useRouter(),
    { focus: focusParam } = useLocalSearchParams<{ focus?: string }>();
  const [foreground, setForeground] = useState(false);
  const [frontRuns, setFrontRuns] = useState(0);
  // The new look's empty sky has been shown once, for this scope: see below. It is kept as the scope it was shown for, so a
  // new account or a new privacy epoch (each is a scope of its own) starts without it, and the next scope's own read decides
  // what shows.
  const [emptySkyFor, setEmptySkyFor] = useState<AccountScope | null>(null);
  const emptySkyUp = emptySkyFor === scope;
  const stations = useRoomStationsOnMap(scope);
  const trial = useUniverseTrial();
  // Made once for this screen; given to the tree only with the switch on. Nothing in it is stored.
  const [outer] = useState(() => createOuterStop());
  // What the surface can put away at the web stop when Back comes (`voyage/over-stop.ts`).
  const [overStop] = useState(createOverStop);
  // What Back and Escape skip while the moment a star becomes a galaxy plays (`voyage/galaxy/galaxy-moment-stage.tsx`).
  const [momentStop] = useState(createOverStop);
  const outerHere = trial.on ? outer : null;
  // The formation story told as a birth in the sky (`voyage/birth/`): the new look where 3D is drawn and motion welcome.
  const skyBirth = useMemo(() => createSkyBirth(session.formation), [session]);
  useDocumentTitle('Universe · KnowScroll');
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      const hold = (value: boolean) => {
        session.setForeground(value);
        setForeground(value);
        // Each time the screen comes to the front the groups may be read again, if the read in hand lacks a star.
        if (value) setFrontRuns((runs) => runs + 1);
      };
      // The app goes to the background: the person is no longer past the rim.
      const active = (value: boolean) => {
        if (!value) outer.leave();
        hold(value);
      };
      active(AppState.currentState === 'active');
      const listener = AppState.addEventListener('change', (value) => active(value === 'active'));
      return () => {
        hold(false);
        listener.remove();
        // The screen blurs, and a visit is what blurs it: it pushes `/visit/<handle>`, so Leave on it lands on your universe,
        // not out among the friends. The stop is left once the rest of this blur has run, after Back's own cleanup has
        // stopped listening to it: the web's history marker would otherwise see Back become impossible and go back, taking
        // the visit with it.
        queueMicrotask(outer.leave);
      };
    }, [session, outer]),
  );
  // Anything that moves to a place leaves the stop, so the flag never outlives the view it was set on.
  useEffect(() => {
    if (state.focusId !== null) outer.leave();
  }, [state.focusId, outer]);
  const { read } = state;
  const { snapshot, sky, loadedSystemIds } = read;
  // The map is its sky (every system) and the loaded systems' places (D-417); it is rebuilt only when one of them changes,
  // not on a status that leaves them as they were.
  const index = useMemo(() => {
    const held: UniverseSceneState = { status: 'ready', active: true, snapshot, sky, loadedSystemIds };
    return indexUniverse(descriptorsOf(held), routesOf(held), skyOf(held));
  }, [snapshot, sky, loadedSystemIds]);
  // The groups (#871): read for your own Universe in the new look, where 3D is drawn; handed down to the stage and the header.
  // A story being told holds back the first groups an account ever has, so the ladder does not move mid-birth.
  const storyOpen = useSyncExternalStore(
    session.formation.subscribe,
    () => Boolean(session.formation.getState().fact),
    () => false,
  );
  const systemIds = useMemo(() => index.systems.map((system) => system.objectId), [index]);
  const groupsWanted = trial.on && state.detail !== 'low' && canDrawSpace() && !lowMemoryDevice();
  const placeGroups = useReadPlaceGroups(scope, groupsWanted, systemIds, storyOpen, frontRuns);
  // The heart of a galaxy is the galaxy's own stop: once the place in focus is no galaxy of the read in hand (Simple drawing chosen,
  // a read that went), the flag is put away, so the first Back is not spent on a stop nothing shows and 3D does not reopen its card.
  const galaxiesHere = placeGroups?.groups.galaxies ?? null;
  const heartFlag = useSyncExternalStore(
    outer.subscribe,
    () => outer.getState().heart,
    () => false,
  );
  useEffect(() => {
    if (heartFlag && !atHeart(true, state.focusId, galaxiesHere)) outer.leaveHeart();
  }, [heartFlag, state.focusId, galaxiesHere, outer]);
  // The group in view, asked for when Back is: the store's own while the read holds it, else the home supercluster. Made new
  // with the read and with the star last visited, which are all it needs of the screen.
  const lastSystemId = systemOfPlace(index.byId, state.lastPlace?.id);
  // The new look's Escape climbs from the ground to the globe, as its Back pill does; with the switch off it is as ever.
  const backSession = useMemo(() => {
    if (outerHere === null) return session;
    const groupsAt: GroupsAt = () =>
      placeGroups === null
        ? null
        : {
            groups: placeGroups.groups,
            inView: groupInView(placeGroups.groups, outerHere.getState().group, lastSystemId),
          };
    return backWithOuter(session, outerHere, groupsAt, overStop, placeGroups?.groups.galaxies ?? null, momentStop);
  }, [session, outerHere, placeGroups, lastSystemId, overStop, momentStop]);
  useUniverseBack(backSession, foreground, trial.on);
  // Home from a friend's Universe by the film: the new look's stage falls into where you are, as theirs did on the way out.
  const homeFallRun = useSyncExternalStore(subscribeHomeFall, homeFallRequested, noHomeFall);
  const homeFall = useMemo(
    () => (trial.on && homeFallRun !== null ? { id: homeFallRun, fromScale: HOME_FALL_SCALE, again: false } : null),
    [trial.on, homeFallRun],
  );
  // `?focus=last` puts the ship at the last place once, when the map first has something to fly to.
  const flown = useRef(false);
  useEffect(() => {
    if (focusParam !== 'last' || flown.current || !foreground || !snapshot) return;
    flown.current = true;
    session.focusLast();
  }, [focusParam, foreground, snapshot, session]);
  const overlayBefore = useRef(state.overlay);
  useEffect(() => {
    const before = overlayBefore.current;
    overlayBefore.current = state.overlay;
    // In the new look a map that closes hands the keyboard back itself (to the chip that opened it): not taken here.
    const mapClosed = trial.on && (before === 'planet-map' || before === 'place');
    if (Platform.OS !== 'web' || mapClosed || !foreground || state.overlay || !state.focusId) return;
    // A region, planet or system with its own target gets focus. Back from an encounter lands on the region
    // marked "you were here"; a planet's globe or map is otherwise the stage itself.
    (
      document.querySelector<HTMLElement>(`[data-testid="universe-focus-${state.focusId}"]`) ??
      (state.youWereHere
        ? document.querySelector<HTMLElement>(`[data-testid="universe-focus-${state.youWereHere}"]`)
        : null) ??
      document.querySelector<HTMLElement>('[data-testid="universe-map"]')
    )?.focus();
  }, [trial.on, foreground, state.overlay, state.focusId, state.historyDepth, state.youWereHere, state.landed]);

  const dust = state.dust.cues.length > 0;
  const emptyNow = read.status === 'empty' && !dust && state.dust.status !== 'idle' && state.dust.status !== 'loading';
  // The first open (D-114) plays once in the account's life, where 3D can be drawn and motion is welcome.
  const opening =
    !reducedMotion && state.detail !== 'low' && breakpoint !== 'desktop' && canDrawSpace() && !lowMemoryDevice();
  const emptySkyWanted = trial.on && state.detail !== 'low' && canDrawSpace() && !lowMemoryDevice();
  const skyBirthHere = emptySkyWanted && !reducedMotion ? skyBirth : null;
  // The Universe is its authored sky with cream controls over it: the same in both appearances (#666). The first open
  // ends on the plain empty screen only where that is what follows it; the new look's empty sky follows it directly.
  const gated = (screenNode: ReactNode) => (
    <View style={styles.sky} {...printedSurface()}>
      <FirstOpenGate
        scope={scope}
        enabled={opening}
        endsOnEmpty={emptyNow && !emptySkyWanted}
        empty={<EmptyUniverseScreen over />}
      >
        {screenNode}
      </FirstOpenGate>
    </View>
  );
  // The new look draws an empty universe as its own sky, with a sleeping core and three sparks, where 3D can be drawn and
  // Simple drawing is not chosen; every other device keeps the plain empty screen. Once it is up a dust read that starts
  // again (the screen came back to the front) does not take it down for a skeleton.
  const settled = state.dust.status !== 'idle' && state.dust.status !== 'loading';
  if (settled && emptySkyWanted && !emptySkyUp) setEmptySkyFor(scope);
  // Dust that has begun to gather keeps the sky: its core stirs (`EmptySky`'s `stirring`) until the first star is born.
  // Every read of the map starts `loading`: a sky that was up stays up through it while the map still has no star (the tab
  // back in front after Explore), so its core, sparks and words do not blink out, and the first star the stage holds back
  // for its birth is born where they were.
  const readingAgain = emptySkyUp && read.status === 'loading' && index.systems.length === 0;
  const emptySky = (read.status === 'empty' || readingAgain) && emptySkyWanted && (settled || emptySkyUp);
  if (read.status === 'empty' && !dust && !emptySky)
    return gated(settled ? <EmptyUniverseScreen /> : <QuietGround label="Looking at your universe" />);
  if (!snapshot && read.status !== 'empty' && !emptySky)
    return gated(<Unavailable session={session} state={state} onExplore={() => router.navigate('/explore')} />);
  return gated(
    <OuterStopContext value={outerHere}>
      <OverStopContext value={outerHere === null ? null : overStop}>
        <GalaxyMomentStopContext value={outerHere === null ? null : momentStop}>
          <PlaceGroupsContext value={trial.on ? placeGroups : null}>
            <SkyBirthContext value={skyBirthHere}>
              <FallInContext value={homeFall}>
                <FrameRateReadout on={trial.frameRate} placed={trial.on}>
                  <UniverseSurface
                    session={session}
                    state={state}
                    index={index}
                    status={emptySky ? undefined : statusOf(state)}
                    stations={stations}
                    onStation={(roomId) => router.push(roomHref(roomId))}
                    notice={<FormationNotice session={session} />}
                    scope={scope}
                    voyage={trial.on}
                    onFriend={(handle) => router.push(`/visit/${encodeURIComponent(handle)}`)}
                    {...(emptySky ? { emptySky: { fallback: <EmptyUniverseScreen /> } } : {})}
                  />
                  <FormationPresentation session={session} />
                </FrameRateReadout>
              </FallInContext>
            </SkyBirthContext>
          </PlaceGroupsContext>
        </GalaxyMomentStopContext>
      </OverStopContext>
    </OuterStopContext>,
  );
}

/** No fall asked for, for a server render. */
const noHomeFall = (): null => null;

/** A cheap first look at whether the opening's 3D scene can run at all; the claim itself waits for its real WebGL context (D-114). */
const canDrawSpace = (): boolean => Platform.OS !== 'web' || typeof WebGL2RenderingContext !== 'undefined';

function QuietGround({ label }: { label: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.ground, { paddingTop: insets.top + spacing[6] }]}>
      <SkyBackdrop />
      <View style={styles.centred}>
        <Skeleton rows={2} label={label} />
      </View>
    </View>
  );
}

/** No map to draw: loading, offline, no longer permitted or a drawing this app cannot read. */
function Unavailable({
  session,
  state,
  onExplore,
}: {
  session: ReturnType<typeof useUniverseSession>['session'];
  state: ReturnType<typeof useUniverseSession>['state'];
  onExplore: () => void;
}) {
  const { read } = state;
  const { breakpoint } = useDisplay();
  if (['idle', 'loading'].includes(read.status)) return <QuietGround label="Loading your universe" />;
  const { heading, message } = unavailableWords(read);
  return (
    <ScreenFrame
      tone="space"
      title="Your universe"
      pageTitle="Universe"
      titleVariant="heading"
      backdrop={<SkyBackdrop />}
      bodyPlacement="center"
    >
      <View style={styles.offline}>
        <View style={styles.offlineMark}>
          <Icon name="wifiOff" size={28} color={space.label} />
        </View>
        <Text variant="heading" heading={2} color={space.label} align="center">
          {heading}
        </Text>
        <Text variant="body" color={space.label2} align="center">
          {message}
        </Text>
        {/* Error · Offline draws the two buttons stacked on a phone; from a tablet up they sit side by side. */}
        <View
          testID="universe-offline-actions"
          style={[styles.actions, breakpoint === 'compact' || breakpoint === 'phone' ? styles.actionsStacked : null]}
        >
          <Button
            label="Refresh map"
            variant="space"
            icon="retry"
            disabled={read.status === 'ended'}
            onPress={() => {
              void session.refresh();
            }}
          />
          <Button
            label="Go to Explore"
            variant="spaceGhost"
            icon="explore"
            role="link"
            href="/explore"
            onPress={onExplore}
          />
        </View>
      </View>
    </ScreenFrame>
  );
}

/** The heading and the one plain line for each reason there is no map to draw (the design's Offline, in three voices). */
export function unavailableWords(read: ReturnType<typeof useUniverseSession>['state']['read']): {
  heading: string;
  message: string;
} {
  if (read.status === 'unsupported')
    return { heading: 'Not on this device yet', message: 'This drawing isn’t supported on this device yet.' };
  if (read.reason === 'authority')
    return { heading: 'No longer available', message: 'Your map is no longer available.' };
  if (read.reason === 'network')
    return {
      heading: 'You’re offline',
      message: 'Your universe is kept. Refresh when you’re connected.',
    };
  return { heading: 'Couldn’t draw your map', message: 'Couldn’t draw your map. Try again in a moment.' };
}

export function UniverseScreen() {
  const { state } = useAccountScope();
  if (state.status === 'signed_in') return <SignedInUniverse scope={state.scope} />;
  return <EmptyUniverseScreen />;
}

const styles = StyleSheet.create({
  sky: { flex: 1 },
  ground: { flex: 1, backgroundColor: space.s0, paddingHorizontal: spacing[5] },
  centred: { flex: 1, justifyContent: 'center', gap: spacing[4] },
  offline: { alignItems: 'center', justifyContent: 'center', gap: spacing[3] },
  offlineMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: 'rgba(255,253,242,0.35)',
    backgroundColor: 'rgba(2,3,8,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], justifyContent: 'center', marginTop: spacing[2] },
  actionsStacked: { flexDirection: 'column', alignItems: 'center' },
});
