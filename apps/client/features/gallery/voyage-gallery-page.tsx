import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, spacing } from '@knowscroll/design-tokens';
import { Text, useDisplay } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { FrameRateReadout } from '../universe/frame-rate/frame-rate-readout';
import type { SpaceFailure } from '../universe/space/space-surface';
import { indexUniverse, viewFor, type Size } from '../universe/universe-layout';
import { UniverseSurface } from '../universe/universe-surface';
import { CLIPPED, useKeepInPlace } from '../universe/voyage/keep-in-place';
import { VoyageStage } from '../universe/voyage/voyage-stage';
import { placeGroups } from '../universe/voyage/groups/group-layout';
import { indexGroups, type GroupsRead } from '../universe/voyage/groups/group-view';
import { PlaceGroupsContext, type PlaceGroupsState } from '../universe/voyage/groups/use-place-groups';
import { createOuterStop, OuterStopContext, type OuterStop } from '../universe/voyage/outer/outer-stop';
import { createVisitMapSession, type VisitMapSession } from '../visit/visit-map-session';
import { createSkyBirth, SkyBirthContext } from '../universe/voyage/birth/sky-birth';
import { createBirthRehearsal, EMPTY_SAMPLE, rehearsedGeography, type RehearsalPhase } from './birth-rehearsal';
import { sampleScene, sampleSystemId, type SampleScene } from './sample-universe';

/** What the stage's station and dust buttons do here: nothing, the sample has no rooms or forming places to open. */
const noop = (): void => {};

/**
 * The stop `?groups=1` or `?groups=2` opens at, as the rail names them: the sample's one cluster, the supercluster round it,
 * and with `groups=2` also the web and the sample's galaxy.
 */
const GROUP_STOPS = ['cluster', 'supercluster', 'web', 'galaxy'] as const;
const SAMPLE_SUPERCLUSTER = 'sample-supercluster';
const SAMPLE_CLUSTER = 'sample-cluster';
/** `groups=2`: the first system is a galaxy of the first cluster. */
const SAMPLE_GALAXY = 10;

/**
 * `groups=2`: nine systems in four clusters of two superclusters, the first system a galaxy, so a ship dragged at the web,
 * at a supercluster, at a cluster and at the galaxy has several places to be drawn into. The first cluster holds the
 * first three systems and the galaxy.
 */
function manyGroups(scene: SampleScene): PlaceGroupsState | null {
  const systems = scene.descriptors
    .filter((descriptor) => descriptor.kind === 'system')
    .map((descriptor) => descriptor.objectId);
  const clusters = [
    { id: SAMPLE_CLUSTER, name: 'Sample cluster', superclusterId: SAMPLE_SUPERCLUSTER },
    { id: 'sample-cluster-2', name: 'Second sample cluster', superclusterId: SAMPLE_SUPERCLUSTER },
    { id: 'sample-cluster-3', name: 'Third sample cluster', superclusterId: SAMPLE_SUPERCLUSTER },
    { id: 'sample-cluster-4', name: 'Fourth sample cluster', superclusterId: 'sample-supercluster-2' },
  ];
  // Three stars to the first cluster, two to the second, one to the third, the rest to the fourth.
  const clusterOf = (index: number): string => clusters[index < 3 ? 0 : index < 5 ? 1 : index < 6 ? 2 : 3]!.id;
  const read: GroupsRead = {
    superclusters: [
      { id: SAMPLE_SUPERCLUSTER, name: 'Sample supercluster' },
      { id: 'sample-supercluster-2', name: 'Second sample supercluster' },
    ],
    clusters,
    stars: systems.map((systemId, index) => ({ systemId, clusterId: clusterOf(index) })),
    galaxies: [{ systemId: sampleSystemId(SAMPLE_GALAXY), formedAt: '2026-12-01T10:00:00.000Z' }],
  };
  const groups = indexGroups(read);
  return groups === null ? null : { groups, placement: placeGroups(read) };
}

/** The sample's systems in one cluster of one supercluster, as an account with groups has them read (`use-place-groups.ts`). */
function sampleGroups(scene: SampleScene): PlaceGroupsState | null {
  const read: GroupsRead = {
    superclusters: [{ id: SAMPLE_SUPERCLUSTER, name: 'Sample supercluster' }],
    clusters: [{ id: SAMPLE_CLUSTER, name: 'Sample cluster', superclusterId: SAMPLE_SUPERCLUSTER }],
    stars: scene.descriptors
      .filter((descriptor) => descriptor.kind === 'system')
      .map((descriptor) => ({ systemId: descriptor.objectId, clusterId: SAMPLE_CLUSTER })),
    galaxies: [],
  };
  const groups = indexGroups(read);
  return groups === null ? null : { groups, placement: placeGroups(read) };
}

/**
 * `?scene=voyage` of the developer space gallery: the Universe's trial look (`VoyageStage`) drawn over the labelled
 * sample universe, so the emulator lane, which cannot sign in, can fly it and drag the ship. The map session is a
 * friend's-universe one (pure and local, over descriptors); it cannot land on a planet, which the flow does not need.
 * The stage fills the screen, as it does on the tab, with the heading and caption laid over it. `groups=1` gives the sample
 * the superclusters and clusters of an account that has them, and the web stop's store, so the group stops and the rail's
 * "Supercluster" and "Cluster" can be seen; `stop=cluster|supercluster` opens at one. `groups=2` is the same with nine
 * systems in four clusters of two superclusters and a galaxy (`stop=web|supercluster|cluster|galaxy`), for dragging the ship
 * over each level. `regions=1` gives the second planet three regions, so its names can be seen coming in. `surface=1` draws the whole Universe
 * screen's chrome (header, chips, a planet's caption) over the stage, as the tab does; the heading and caption of this page
 * stay under it.
 */
export function VoyageGalleryPage({ birth = false }: { readonly birth?: boolean } = {}) {
  useDocumentTitle('Voyage · KnowScroll');
  const insets = useSafeAreaInsets();
  const { reducedMotion } = useDisplay();
  const params = useLocalSearchParams<{ groups?: string; stop?: string; surface?: string; regions?: string }>();
  const many = params.groups === '2';
  const [sample] = useState(() => sampleScene({ regions: params.regions === '1', more: many }));
  const grouped = useMemo(
    () => (many ? manyGroups(sample) : params.groups === '1' ? sampleGroups(sample) : null),
    [many, params.groups, sample],
  );
  const [outer] = useState<OuterStop | null>(() => (params.groups === '1' || many ? createOuterStop() : null));
  const groupStop = GROUP_STOPS.find((stop) => stop === params.stop) ?? 'cluster';
  useEffect(() => {
    if (outer === null) return;
    if (groupStop === 'web') outer.enterWeb();
    else if (groupStop !== 'galaxy')
      outer.enterGroup({ level: groupStop, id: groupStop === 'cluster' ? SAMPLE_CLUSTER : SAMPLE_SUPERCLUSTER });
  }, [outer, groupStop]);
  // `&birth=1` rehearses a first star's birth: the page starts on an empty universe (`birth-rehearsal.ts`).
  const [rehearsal] = useState(() => (birth ? createBirthRehearsal(sample) : null));
  const [scene, setScene] = useState<SampleScene>(rehearsal === null ? sample : EMPTY_SAMPLE);
  const [phase, setPhase] = useState<RehearsalPhase | null>(null);
  const skyBirth = useMemo(() => (rehearsal === null ? null : createSkyBirth(rehearsal.formation)), [rehearsal]);
  // The session is made and filled before the first render, so the stage's first frame already has the sample places.
  // The initialiser touches only the session it makes, so running it twice (StrictMode) is harmless.
  const [session] = useState(() => {
    const made = createVisitMapSession({ refresh: () => Promise.resolve() });
    made.setForeground(true);
    made.setDescriptors(scene.descriptors, scene.looks);
    return made;
  });
  useEffect(() => {
    if (rehearsal === null || skyBirth === null) return;
    return rehearsal.run(
      skyBirth,
      (next) => {
        session.setDescriptors(next.descriptors, next.looks);
        setScene(next);
      },
      setPhase,
    );
  }, [rehearsal, skyBirth, session]);
  const [failure, setFailure] = useState<SpaceFailure>();
  // The page is the only holder of the session, so leaving it drops the session with it; only its foreground is kept honest.
  useEffect(() => {
    session.setForeground(true);
    return () => session.setForeground(false);
  }, [session]);
  useEffect(() => session.configure({ detail: 'full', reducedMotion }), [session, reducedMotion]);
  // `groups=2&stop=galaxy` opens at the sample's galaxy, the first system.
  useEffect(() => {
    if (many && groupStop === 'galaxy') void session.focus(sampleSystemId(SAMPLE_GALAXY));
  }, [many, groupStop, session]);
  return (
    <View style={styles.page}>
      {/* The readout is always on here: the emulator's screenshots carry the frame rate. */}
      <FrameRateReadout on>
        <SkyBirthContext value={skyBirth}>
          <OuterStopContext value={outer}>
            <PlaceGroupsContext value={grouped}>
              <VoyageGalleryStage
                session={session}
                scene={scene}
                rehearsing={rehearsal !== null}
                outer={outer}
                surface={params.surface === '1'}
                onUnavailable={setFailure}
              />
            </PlaceGroupsContext>
          </OuterStopContext>
        </SkyBirthContext>
      </FrameRateReadout>
      {params.surface === '1' ? null : (
        <View pointerEvents="none" style={[styles.words, { top: insets.top + spacing[3] }]}>
          <Text variant="heading" heading={1} color={space.label}>
            Voyage
          </Text>
          <Text variant="label" color={space.label2}>
            Labelled sample places, not yours. Tap a system to fly there; drag the ship to a place.
          </Text>
          {phase === null ? null : (
            <Text variant="label" color={space.label2} testID="voyage-birth-phase">
              {phase}
            </Text>
          )}
          {failure === undefined ? null : (
            <Text variant="label" color={space.label2} testID="ks-voyage-failure">
              {`Simple lists shown (${failure})`}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/** The stage over the sample places, with the map session's state read as the Universe screen reads it. */
function VoyageGalleryStage({
  session,
  scene,
  rehearsing,
  outer,
  surface,
  onUnavailable,
}: {
  readonly session: VisitMapSession;
  readonly scene: SampleScene;
  /** The page rehearses a birth: the stage is given the shown places' geography. */
  readonly rehearsing: boolean;
  /** The web stop's store, given with `groups=1`: the stage then draws the group stops. */
  readonly outer: OuterStop | null;
  /** The whole Universe screen's chrome is drawn over the stage (the header, chips, a planet's caption). */
  readonly surface: boolean;
  readonly onUnavailable: (reason: SpaceFailure) => void;
}) {
  const shown = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  // The birth's rehearsal: the stage tells a new place from an old one by the geography, which a friend's map keeps none of.
  const geography = useMemo(() => (rehearsing ? rehearsedGeography(scene) : undefined), [rehearsing, scene]);
  const state = useMemo(
    () => (geography === undefined ? shown : { ...shown, read: { ...shown.read, geography } }),
    [shown, geography],
  );
  const index = useMemo(() => indexUniverse(scene.descriptors, []), [scene]);
  const view = viewFor(index, state.focusId, state.landed);
  const [size, setSize] = useState<Size>({ width: 390, height: 640 });
  const onLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };
  // The tabs' layout stands the Universe after the shell's rail, with the left inset in its margin, from a tablet's width up.
  const insets = useSafeAreaInsets();
  const { breakpoint } = useDisplay();
  // The stage that draws without the surface cannot be scrolled away either (#995).
  const stageRef = useRef<ComponentRef<typeof View>>(null);
  useKeepInPlace(stageRef, !surface);
  if (surface)
    return (
      <View
        testID="voyage-gallery-stage"
        style={[styles.stage, breakpoint === 'tablet' || breakpoint === 'desktop' ? { marginLeft: insets.left } : null]}
      >
        <UniverseSurface
          session={session}
          state={state}
          index={index}
          status={undefined}
          voyage
          stations={scene.stations}
          onFriend={noop}
        />
      </View>
    );
  return (
    <View ref={stageRef} testID="voyage-gallery-stage" style={[styles.stage, CLIPPED]} onLayout={onLayout}>
      <VoyageStage
        session={session}
        state={state}
        index={index}
        size={size}
        view={view}
        stations={scene.stations}
        onDust={noop}
        onStation={noop}
        onUnavailable={onUnavailable}
        {...(outer === null ? {} : { outerStop: outer, hasWeb: true })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: space.s0 },
  stage: { flex: 1, overflow: 'hidden' },
  words: { position: 'absolute', left: spacing[5], right: spacing[5], gap: spacing[1] },
});
