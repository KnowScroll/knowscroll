/** The row of chips at the foot of the map, and where each one leads from the view shown. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { SpaceChip } from '../space-chip';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';
import { AllFriendsChip } from '../voyage/outer/all-friends-list';
import { returnOffered, type ReturnTarget } from '../voyage/return-chip';
import type { FriendsBeyond } from './use-friends-beyond';

/** Makes the chips of a view: the ones in view, and during a step down the ones being left. */
export function chipsRowsOf({
  session,
  state,
  index,
  places,
  visitor,
  scope,
  voyage,
  wide,
  commonOf,
  beyond: { outer, atOuter, outerFriends },
  friendSheet,
  card,
  sheet,
  searching,
  shipSheet,
  heartCard,
  awayCard,
  fallRunning,
  mapOffered,
  openMap,
  returnTo,
  recentreChip,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  readonly places: readonly unknown[];
  /** Given on a friend's universe. */
  readonly visitor: object | undefined;
  readonly scope: AccountScope | undefined;
  readonly voyage: boolean;
  readonly wide: boolean;
  /** A friend's "What we have in common" chip, where it is offered. */
  readonly commonOf: { readonly chip: ReactNode } | undefined;
  readonly beyond: FriendsBeyond;
  /** Whatever else is up over the map: most of these put the chips away. */
  readonly friendSheet: ReactNode;
  readonly card: ReactNode;
  readonly sheet: ReactNode;
  readonly searching: boolean;
  readonly shipSheet: ReactNode;
  readonly heartCard: ReactNode;
  readonly awayCard: ReactNode;
  readonly fallRunning: boolean;
  readonly mapOffered: boolean;
  readonly openMap: () => void;
  readonly returnTo: ReturnTarget | undefined;
  readonly recentreChip: ReactNode;
}): (shown: UniverseView) => ReactNode {
  // A system's Reels and Scrolls (#697): the way in from a system, with or without a planet. Only on the person's own map.
  const findsOf = (shown: UniverseView) => (!visitor && scope && shown.kind === 'system' ? shown.system : undefined);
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
  return (shown: UniverseView): ReactNode =>
    // Past the rim there is one chip, the way to every friend: nothing of your own universe is a place to go from here.
    atOuter && shown.kind === 'universe' ? (
      friendSheet ? null : (
        <View style={styles.chips}>
          {recentreChip}
          <AllFriendsChip
            count={outerFriends.friends.length}
            status={outerFriends.status}
            complete={outerFriends.complete}
            onPress={outer!.store.openList}
          />
        </View>
      )
    ) : !card && !sheet && !searching && !shipSheet && !heartCard && awayCard === null && !fallRunning ? (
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
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], alignItems: 'center' },
});
