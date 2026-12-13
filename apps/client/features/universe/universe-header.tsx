import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { space, spacing } from '@knowscroll/design-tokens';
import { AccountButton, IconButton, Tag, Text, useDisplay } from '@knowscroll/ui';
import { useAccountInitial } from '../../providers/account-scope';
import { SpaceChip } from './space-chip';
import type { UniverseView } from './universe-layout';
import type { UniverseMapSession, UniverseViewState } from './universe-session';
import { climbOneStop, climbsToGlobe } from './voyage/ladder';
import { OUTER_TITLE, OWN_UNIVERSE_NAME } from './voyage/outer/outer-copy';

/**
 * What the header says for each view (U01, U02, U03): the screen title with search and the Lately
 * lens at the root; a Back pill that names where it goes below it; the system's or planet's name
 * as the screen's heading.
 */
export function UniverseHeader({
  session,
  state,
  view,
  hasPlaces,
  onSearch,
  visitor,
  systemFacts,
  starLine,
  universeLine,
  desktop = false,
  voyage = false,
  outer,
  group,
  galaxy,
  starBack,
  onSettings,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly view: UniverseView;
  readonly hasPlaces: boolean;
  readonly onSearch: () => void;
  /** A friend's universe (U06): their name, and none of the controls that mean something only for your own map. */
  readonly visitor?: { readonly ownerName: string };
  /** On the desktop a system says what it holds: "3 planets · 1 room" (D02). Not used in the new look, which gives `starLine`. */
  readonly systemFacts?: string;
  /** The new look's mono line under a star's name (`starLine`), on a phone as on the desktop. */
  readonly starLine?: string;
  /** The new look's mono line under "Your universe" (`universeLine`): "All of it · 7 stars". */
  readonly universeLine?: string;
  /**
   * The desktop layout. In the old look Browse carries search and Settings carries the Lately preference, so the header
   * shows neither. The new look keeps the phone's tools on a desktop too (#951): see `onSettings`.
   */
  readonly desktop?: boolean;
  /** This device is trying the new look: the Back pill climbs one stop at a time, from the ground to the planet's globe first. */
  readonly voyage?: boolean;
  /**
   * The person is past the rim of their universe, among their friends' (the outer stop): the title, the line under it
   * ("14 friends") and the Back pill that returns: one stop down, to the web where there is one. Only for the whole
   * universe, never a friend's.
   */
  readonly outer?: { readonly line: string; readonly onLeave: () => void };
  /** The name the Back pill carries from a star, for a universe with groups (#871): the star's cluster, where Back lands. */
  readonly starBack?: string;
  /**
   * The person is at a supercluster or a cluster of their own universe (#871): the group's name is the title, with "A
   * supercluster" or "A cluster" under it (never a count of what was read), and the Back pill goes one stop out, named for
   * where it goes.
   */
  readonly group?: {
    readonly name: string;
    readonly level: 'supercluster' | 'cluster';
    readonly backLabel: string;
    readonly onBack: () => void;
  };
  /**
   * The person is inside a galaxy of their own universe (#928): at it, at its black hole, at one of its stars (a topic) or at a
   * planet of one (a facet). The place's name is the title with the galaxy's own mono line under it, and Back goes one stop out,
   * named for where it goes.
   */
  readonly galaxy?: {
    readonly title: string;
    readonly line: string;
    readonly backLabel: string;
    readonly onBack: () => void;
  };
  /**
   * The new look on a desktop (#951, the owner's G7.3 answer): a Settings chip at the end of the tools, beside search and
   * Lately, at every stop. Settings then keeps Simple drawing; Lately is the chip.
   */
  readonly onSettings?: () => void;
}) {
  const router = useRouter();
  const initial = useAccountInitial();
  const { breakpoint } = useDisplay();
  // From 1024 px the rail carries the avatar (D-006 c).
  const accountInHeader = breakpoint !== 'desktop';
  // The phone's tools (search, Lately): on a phone, and on a desktop in the new look, which keeps them (#951).
  const tools = !desktop || voyage;
  const settings = onSettings ? (
    <SpaceChip testID="universe-settings" label="Settings" variant="ghost" glass={voyage} onPress={onSettings} />
  ) : null;
  const lens = (
    <SpaceChip
      testID="universe-lately"
      label="Lately"
      dot={state.lately}
      toggled={state.lately}
      variant={state.lately ? 'solid' : 'ghost'}
      glass={voyage}
      onPress={() => session.setLately(!state.lately)}
    />
  );
  if (view.kind === 'universe' && visitor)
    return (
      <View style={styles.root}>
        {(hasPlaces && tools) || settings ? (
          <View style={[styles.row, styles.start]}>
            {hasPlaces && tools ? (
              <IconButton
                icon="search"
                label={`Search ${visitor.ownerName}’s universe`}
                variant="onSpace"
                onPress={onSearch}
                testID="universe-search"
              />
            ) : null}
            {settings}
          </View>
        ) : null}
      </View>
    );
  if (view.kind === 'universe' && outer)
    return (
      <View style={styles.root}>
        <View style={styles.row}>
          <SpaceChip
            testID="universe-up"
            variant="solid"
            icon="back"
            label={OWN_UNIVERSE_NAME}
            accessibilityLabel={`Back to ${OWN_UNIVERSE_NAME}`}
            onPress={outer.onLeave}
          />
          {settings}
        </View>
        <View style={styles.block}>
          <Text variant="heading" heading={1} color={space.label}>
            {OUTER_TITLE}
          </Text>
          <Text variant="label" color={space.label2} aria-live="polite" testID="outer-line">
            {outer.line}
          </Text>
        </View>
      </View>
    );
  if (view.kind !== 'universe' && galaxy)
    return (
      <View style={styles.root}>
        <View style={styles.row}>
          <View style={[styles.actions, styles.back]}>
            <SpaceChip
              testID="universe-up"
              variant="solid"
              icon="back"
              label={galaxy.backLabel}
              accessibilityLabel={`Back to ${galaxy.backLabel}`}
              onPress={galaxy.onBack}
            />
          </View>
          <View style={styles.actions}>
            {hasPlaces && tools ? lens : null}
            {hasPlaces && tools ? (
              <IconButton
                icon="search"
                label="Search your universe"
                variant="onSpaceDark"
                onPress={onSearch}
                testID="universe-search"
              />
            ) : null}
            {settings}
          </View>
        </View>
        <View style={styles.block}>
          <Text variant="displayL" heading={1} color={space.label} style={styles.name}>
            {galaxy.title}
          </Text>
          <Text variant="label" color={space.label2} testID="universe-galaxy-line">
            {galaxy.line}
          </Text>
        </View>
      </View>
    );
  if (view.kind === 'universe' && group)
    return (
      <View style={styles.root}>
        <View style={styles.row}>
          <View style={[styles.actions, styles.back]}>
            <SpaceChip
              testID="universe-up"
              variant="solid"
              icon="back"
              label={group.backLabel}
              accessibilityLabel={`Back to ${group.backLabel}`}
              onPress={group.onBack}
            />
          </View>
          <View style={styles.actions}>
            {hasPlaces && tools ? lens : null}
            {hasPlaces && tools ? (
              <IconButton
                icon="search"
                label="Search your universe"
                variant="onSpaceDark"
                onPress={onSearch}
                testID="universe-search"
              />
            ) : null}
            {settings}
          </View>
        </View>
        <View style={styles.block}>
          <Text variant="heading" heading={1} color={space.label}>
            {group.name}
          </Text>
          <Text variant="label" color={space.label2} testID="universe-group-line">
            {group.level === 'supercluster' ? 'A supercluster' : 'A cluster'}
          </Text>
          {state.absent ? (
            <Text variant="body" color={space.label2}>
              Everything is where you left it.
            </Text>
          ) : null}
        </View>
      </View>
    );
  if (view.kind === 'universe')
    return (
      <View style={styles.root}>
        <View style={styles.row}>
          <Text variant="heading" heading={1} color={space.label} style={styles.title}>
            Your universe
          </Text>
          {accountInHeader ? (
            <AccountButton
              onPress={() => router.navigate('/account')}
              href="/account"
              surface="dark"
              {...(initial === undefined ? {} : { initial })}
            />
          ) : null}
        </View>
        {universeLine !== undefined ? (
          // What it is, then, after a long absence, that nothing moved: the two hang together under the title.
          <View style={styles.block}>
            <Text variant="label" color={space.label2} testID="universe-line">
              {universeLine}
            </Text>
            {state.absent ? (
              <Text variant="body" color={space.label2}>
                Everything is where you left it.
              </Text>
            ) : null}
          </View>
        ) : state.absent ? (
          <Text variant="body" color={space.label2} style={styles.subtitle}>
            Everything is where you left it.
          </Text>
        ) : null}
        {(hasPlaces && tools) || settings ? (
          <View style={styles.actions}>
            {hasPlaces && tools ? (
              <>
                <IconButton
                  icon="search"
                  label="Search your universe"
                  variant="onSpace"
                  onPress={onSearch}
                  testID="universe-search"
                />
                {lens}
              </>
            ) : null}
            {settings}
          </View>
        ) : null}
      </View>
    );
  const parent =
    view.kind === 'system'
      ? undefined
      : session.places().find((place) => place.id === (view.kind === 'planet' ? view.planet.parentId : ''));
  // The new look names your own map as the screen's title does; a friend's keeps their name.
  const universeName = visitor ? `${visitor.ownerName}’s universe` : voyage ? OWN_UNIVERSE_NAME : 'Universe';
  const toGlobe = voyage && climbsToGlobe(view);
  // The new look searches from every stop: a small dark-glass circle at the right end of the Back row.
  const miniSearch =
    voyage && hasPlaces ? (
      <IconButton
        icon="search"
        label={visitor ? `Search ${visitor.ownerName}’s universe` : 'Search your universe'}
        variant="onSpaceDark"
        onPress={onSearch}
        testID="universe-search"
      />
    ) : null;
  const backLabel =
    view.kind === 'system'
      ? (starBack ?? universeName)
      : view.selectedRegion || toGlobe
        ? view.planet.label
        : (parent?.label ?? universeName);
  const title = view.kind === 'system' ? view.system.label : view.planet.label;
  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <View style={[styles.actions, styles.back]}>
          <SpaceChip
            testID="universe-up"
            variant="solid"
            icon="back"
            label={backLabel}
            accessibilityLabel={`Back to ${backLabel}`}
            onPress={() => (voyage ? climbOneStop(session, view) : session.up())}
          />
          {view.kind === 'planet' && view.landed ? (
            <View style={styles.level} testID="universe-level">
              <Text variant="metaS" color="#111111" style={styles.levelText}>
                {view.selectedRegion ? 'REGION' : 'PLANET'}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.actions}>
          {view.kind === 'system' && !visitor && tools ? lens : null}
          {miniSearch}
          {settings}
        </View>
      </View>
      {view.kind === 'system' ? (
        <View style={styles.block}>
          <Text variant="displayL" heading={1} color={space.label} style={styles.name}>
            {title}
          </Text>
          <Text variant="label" color={space.label2} testID="universe-star-line">
            {voyage && starLine !== undefined
              ? starLine
              : systemFacts === undefined
                ? 'A system'
                : `A system · ${systemFacts}`}
          </Text>
          {view.system.truthStatus === 'hypothetical' ? <Tag label="Hypothetical" variant="hypothetical" /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing[3] },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3], minHeight: 48 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  title: { flexShrink: 1 },
  /** A row of tools alone, from the left: search, then Settings (a friend's universe on a desktop). */
  start: { justifyContent: 'flex-start' },
  /** The Back pill gives way to the lens beside it, so a long name never pushes it off the screen. */
  back: { flexShrink: 1, minWidth: 0 },
  subtitle: { marginTop: -spacing[2] },
  /** The level of a landed view, a small orange tag beside Back (U04). */
  level: { backgroundColor: '#ff684c', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 },
  levelText: { fontSize: 10, lineHeight: 12, letterSpacing: 1.1 },
  block: { gap: 2, paddingTop: spacing[2] },
  name: { fontSize: 30, lineHeight: 34 },
});
