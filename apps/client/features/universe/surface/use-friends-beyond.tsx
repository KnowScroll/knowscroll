/** Past your rim, among your friends' universes: the outer stop as the chrome reads it, and the card of a tapped friend. */
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { UniverseView } from '../universe-layout';
import { FriendSheet } from '../voyage/outer/friend-sheet';
import { useOuterStop, useOuterStopState } from '../voyage/outer/outer-stop';
import { useOuterFriends } from '../voyage/outer/use-outer-friends';

export function useFriendsBeyond({
  own,
  onFriend,
  scope,
  view,
}: {
  readonly own: boolean;
  readonly onFriend: ((handle: string) => void) | undefined;
  readonly scope: AccountScope | undefined;
  readonly view: UniverseView;
}) {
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
  return { outer, outerState, atOuter, atWeb, outerFriends, cardFriend, setFriendCard };
}

export type FriendsBeyond = ReturnType<typeof useFriendsBeyond>;

/** The tapped friend's card, the scrim that goes with it, and the tap that opens it. */
export function friendCardOf(
  { outer, outerFriends, cardFriend, setFriendCard }: FriendsBeyond,
  focusInSurface: (testId: string) => void,
) {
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
  // A tap outside a friend's card puts it away. Out of the tab order and of assistive technology: Escape and Close do
  // the same, and the card holds the keyboard.
  const friendScrim = friendSheet ? (
    <Pressable
      testID="outer-friend-scrim"
      style={StyleSheet.absoluteFill}
      focusable={false}
      tabIndex={-1}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      onPress={() => closeFriendCard(cardFriend?.handle)}
    />
  ) : null;
  return { openFriendCard, friendSheet, friendScrim };
}
