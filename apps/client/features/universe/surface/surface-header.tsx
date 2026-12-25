/** What stands at the top of the map for a view: the search card, or the header with its mono lines and its way back. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { RoomStation } from '@knowscroll/contracts';
import { space, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { SpaceChip } from '../space-chip';
import { UniverseHeader } from '../universe-header';
import { isQuiet, planetCountOf, type UniverseIndex, type UniverseView } from '../universe-layout';
import { FIRST_STARS_LINE, starLine, universeLine } from '../universe-lines';
import { countOf } from '../universe-lists';
import { UniverseSearchPanel } from '../universe-search-panel';
import type { UniversePlace, UniverseMapSession, UniverseViewState } from '../universe-session';
import { planetsShown, starsShown } from '../voyage/birth/held-places';
import { galaxyWords } from '../voyage/galaxy/galaxy-words';
import { nameOfGroup, outwardOfGroup, superclusterOfGroup } from '../voyage/groups/group-view';
import { climbOneStop } from '../voyage/ladder';
import { friendsLine, OWN_UNIVERSE_NAME } from '../voyage/outer/outer-copy';
import type { FriendsBeyond } from './use-friends-beyond';
import type { Galaxies } from './use-galaxies';

/** The desktop's Browse and Settings chips, over the map; a phone has none. */
export function desktopControlsOf({
  wide,
  emptySky,
  session,
}: {
  readonly wide: boolean;
  /** The empty universe's sky: there is nothing to browse. */
  readonly emptySky: object | undefined;
  readonly session: UniverseMapSession;
}): ReactNode {
  return wide ? (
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
}

/** Makes the header of a view: the one in view, and during a step down the one being left. */
export function headersOf({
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
  beyond: { outer, outerState, atOuter, atWeb, outerFriends },
  read: { groupsRead, groupStop, starBackName, fallDoor, fall, galaxies },
  globeLandmarkOf,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  readonly view: UniverseView;
  readonly places: readonly UniversePlace[];
  readonly visitor: { readonly ownerName: string } | undefined;
  readonly stationsOfOwn: readonly RoomStation[] | undefined;
  readonly onStation: ((roomId: string) => void) | undefined;
  readonly voyage: boolean;
  readonly wide: boolean;
  readonly held: ReadonlySet<string>;
  readonly searching: boolean;
  readonly keepLit: (next: readonly string[] | null) => void;
  readonly desktopTools: boolean;
  readonly openSearch: () => void;
  readonly controls: ReactNode;
  readonly hasWeb: boolean;
  readonly beyond: FriendsBeyond;
  readonly read: Galaxies;
  readonly globeLandmarkOf: (shown: UniverseView) => ReactNode;
}): (shown: UniverseView) => ReactNode {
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
  return (shown: UniverseView): ReactNode =>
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
                  onLeave: outer!.store.down,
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
}

const styles = StyleSheet.create({
  desktopControls: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  headerStack: { gap: spacing[3] },
});
