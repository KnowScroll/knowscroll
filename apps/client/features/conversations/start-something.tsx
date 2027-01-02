import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope, ShareTarget } from '@knowscroll/client-core';
import { universe } from '@knowscroll/design-tokens';
import { CardRow, cardRule, CardSheet, Icon, PressScale, useFocusRing, type IconName } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useShows } from '../access/shown';
import { MatchingSheet } from '../rooms/matching-sheet';
import { NewPrivateRoomSheet } from '../rooms/new-private-room-sheet';
import { roomHref } from '../rooms/room-links';
import { useMatchingOptIn } from '../rooms/use-matching';
import { useRoomList } from '../rooms/use-room';
import { conversationHref, newConversationHref } from './conversation-links';
import { FriendList } from './friend-list';
import { StartFromTalkSheet } from './start-from-talk-sheet';
import { useTalkListLook } from './talk-list-look';
import { useFriends } from './use-friends';

type Sheet = 'menu' | 'friend' | 'thread' | 'room' | 'matching';

export interface StartSomething {
  /** Opens the menu. */
  readonly open: () => void;
  readonly messageFriend: () => void;
  /** Absent while matching can't be offered. */
  readonly meet: (() => void) | undefined;
  /** Every sheet behind these. Draw them once, beside the page. */
  readonly sheets: ReactNode;
}

function FriendPicker({ scope, onClose }: { readonly scope: AccountScope; readonly onClose: () => void }) {
  const router = useRouter();
  const friends = useFriends(scope);
  const write = ({ person, conversation }: ShareTarget) =>
    closeThen(onClose, () =>
      router.push(conversation === undefined ? newConversationHref(person.personId) : conversationHref(conversation)),
    );
  return (
    <FriendList friends={friends} onPick={write} onInvite={() => closeThen(onClose, () => router.push('/friends'))} />
  );
}

/**
 * Everything that begins in Talk (D-506): one menu behind its +, and the sheets it opens. One sheet is open at a time:
 * the menu leaves before the next one comes, so on the web the focus goes back to the + in between.
 */
export function useStartSomething(scope: AccountScope): StartSomething {
  const router = useRouter();
  const shows = useShows();
  const rooms = useRoomList(scope);
  const { optIn } = useMatchingOptIn(scope);
  const [sheet, setSheet] = useState<Sheet>();
  /** What comes once the menu has left. */
  const [next, setNext] = useState<Sheet>();
  // Matching is offered to somebody who has not said yes and is in no such room yet (V6_P01). Until the server has said
  // both, it is not offered: the answer is never guessed, and no row goes away under a finger.
  const inEngineRoom = rooms.items.some((item) => item.room.kind === 'engine' && item.standing !== 'invited');
  const canMeet = optIn !== undefined && !optIn.enabled && !rooms.loading && !rooms.failed && !inEngineRoom;
  const close = () => setSheet(undefined);
  const after = (which: Sheet) => () => {
    setNext(which);
    close();
  };
  const rows: readonly { icon: IconName; label: string; detail: string; onPress: () => void }[] = [
    { icon: 'talk', label: 'Message a friend', detail: 'Pick a friend and say hello', onPress: after('friend') },
    ...(shows('start:thread')
      ? [
          {
            icon: 'branch' as const,
            label: 'Start a thread',
            detail: 'Read a series with friends, part by part',
            onPress: after('thread'),
          },
        ]
      : []),
    ...(shows('start:room')
      ? [
          {
            icon: 'house' as const,
            label: 'New private room',
            detail: 'Only people who are invited can join',
            onPress: after('room'),
          },
        ]
      : []),
    ...(canMeet
      ? [
          {
            icon: 'meet' as const,
            label: 'Meet people who read what you read',
            detail: 'KnowScroll finds a room of readers like you',
            onPress: after('matching'),
          },
        ]
      : []),
    {
      icon: 'link',
      label: 'Invite a friend to KnowScroll',
      detail: 'Send a link to join',
      onPress: () => closeThen(close, () => router.push('/friends')),
    },
  ];
  return {
    open: () => {
      setNext(undefined);
      setSheet('menu');
    },
    messageFriend: () => setSheet('friend'),
    meet: canMeet ? () => setSheet('matching') : undefined,
    sheets: (
      <>
        <CardSheet
          visible={sheet === 'menu'}
          label="Start something"
          title="Start something"
          onClose={close}
          onGone={() => {
            setSheet(next);
            setNext(undefined);
          }}
          testID="start-something"
        >
          <View>
            {rows.map(({ icon, ...row }, n) => (
              <View key={row.label} style={n === 0 ? null : cardRule}>
                <CardRow {...row} leading={<Icon name={icon} size={22} color={universe.ink} />} />
              </View>
            ))}
          </View>
        </CardSheet>
        <CardSheet
          visible={sheet === 'friend'}
          label="Message a friend"
          title="Message a friend"
          onClose={close}
          testID="message-friend"
        >
          <FriendPicker scope={scope} onClose={close} />
        </CardSheet>
        <StartFromTalkSheet visible={sheet === 'thread'} scope={scope} onClose={close} />
        <MatchingSheet scope={scope} visible={sheet === 'matching'} onClose={close} />
        <NewPrivateRoomSheet
          scope={scope}
          visible={sheet === 'room'}
          onClose={close}
          onMade={(roomId) => closeThen(close, () => router.push(roomHref(roomId)))}
        />
      </>
    ),
  };
}

/** Talk's +. */
export function StartButton({ start }: { readonly start: StartSomething }) {
  const { focusTone } = useTalkListLook();
  const focus = useFocusRing(focusTone);
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel="Start something"
      aria-haspopup="dialog"
      onPress={start.open}
      testID="talk-new"
      style={[styles.plus, focus.style]}
    >
      <Icon name="plus" size={20} strokeWidth={2.6} color={universe.paper} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  plus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: universe.cobalt,
  },
});
