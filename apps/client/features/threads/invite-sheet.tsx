import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { inviteNote, threadIsFull, type InviteOutcome } from '@knowscroll/client-core';
import type { PublicPersonRef, ThreadParticipant } from '@knowscroll/contracts';
import { spacing, talkThemes, universe } from '@knowscroll/design-tokens';
import { CardButton, CardSheet, Icon, Text } from '@knowscroll/ui';
import { FriendList } from '../conversations/friend-list';
import type { FriendsRead } from '../conversations/use-friends';
import { ReadsEverything } from './reads-everything';

export interface InviteSheetProps {
  readonly visible: boolean;
  /** What the thread is called. */
  readonly title: string;
  readonly friends: FriendsRead;
  readonly participants: readonly ThreadParticipant[];
  readonly onInvite: (personId: string) => Promise<InviteOutcome>;
  /** The friend has the invitation. The sheet closes by itself. */
  readonly onInvited: (friend: PublicPersonRef) => void;
  /** Somebody without friends here goes to invite one to KnowScroll. */
  readonly onNoFriends: () => void;
  readonly onClose: () => void;
}

const troubleWords = (outcome: InviteOutcome, name: string): string | undefined => {
  if (outcome === 'refused') return `${name} can’t be invited to this thread.`;
  if (outcome === 'unconfirmed') return `Couldn’t tell if ${name} was invited. Check your connection, then try again.`;
  if (outcome === 'failed') return `Couldn’t invite ${name}. Try again.`;
  return undefined;
};

/**
 * Invites one friend into a thread that has started (D-510). What it says first is that they can read everything already
 * said. A friend who can't be invited is said to be so and never why: that could tell who blocked whom.
 */
export function InviteSheet({
  visible,
  title,
  friends,
  participants,
  onInvite,
  onInvited,
  onNoFriends,
  onClose,
}: InviteSheetProps) {
  const [picked, setPicked] = useState<PublicPersonRef>();
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<InviteOutcome>();
  /** Who the trouble is about: the choice is let go when a friend can't be invited. */
  const [about, setAbout] = useState<PublicPersonRef>();
  /** Counts how often it was open: an answer that comes after it was closed must not close it when it is open again. */
  const opening = useRef(0);
  const noteOf = (personId: string) => inviteNote(participants, personId);
  const full = threadIsFull(participants);
  const nobody =
    friends.status === 'ready' &&
    friends.items.length > 0 &&
    friends.items.every(({ person }) => noteOf(person.personId) !== undefined);
  // Somebody who got into the thread meanwhile can't be picked any more.
  const friend = picked === undefined || (!sending && noteOf(picked.personId) !== undefined) ? undefined : picked;
  // Once they are among the people there is nothing left to say.
  const words =
    trouble === undefined || about === undefined || noteOf(about.personId) !== undefined
      ? undefined
      : troubleWords(trouble, about.displayName);
  const invite = async () => {
    if (friend === undefined || sending) return;
    setSending(true);
    setTrouble(undefined);
    setAbout(friend);
    const asked = opening.current;
    const outcome = await onInvite(friend.personId);
    setSending(false);
    if (outcome === 'invited') {
      onInvited(friend);
      if (asked === opening.current) onClose();
      return;
    }
    setTrouble(outcome);
    if (outcome === 'refused') setPicked(undefined);
  };
  const again = friend !== undefined && (trouble === 'unconfirmed' || trouble === 'failed');
  const name = `Invite to ${title}`;
  return (
    <CardSheet
      visible={visible}
      label={name}
      title={name}
      onClose={onClose}
      onGone={() => {
        opening.current++;
        setPicked(undefined);
        setTrouble(undefined);
      }}
      testID="invite-sheet"
      foot={
        full || nobody || friends.items.length === 0 ? undefined : (
          <View style={styles.foot}>
            <View accessibilityLiveRegion="polite" style={words === undefined ? styles.none : styles.trouble}>
              {words === undefined ? null : (
                <>
                  <Icon name="alert" size={18} color={talkThemes.sky.menu.danger} />
                  <Text variant="bodyS" color={talkThemes.sky.menu.danger} style={styles.grows}>
                    {words}
                  </Text>
                </>
              )}
            </View>
            <CardButton
              wide
              kind="main"
              label={again ? 'Try again' : friend === undefined ? 'Invite' : `Invite ${friend.displayName}`}
              busy={sending}
              busyLabel="Inviting"
              disabled={friend === undefined}
              onPress={() => void invite()}
              testID="invite-to-thread"
            />
          </View>
        )
      }
    >
      <View style={styles.body}>
        {full ? (
          <Text variant="bodyS" color={universe.ink}>
            This thread is full. Nine people can be in one thread.
          </Text>
        ) : (
          <>
            <ReadsEverything
              lead="They can read everything already said here."
              words="Every message and every moment shared since the thread began."
            />
            {nobody ? (
              <Text variant="bodyS" color={universe.ink}>
                All your friends are in this thread already.
              </Text>
            ) : null}
            <FriendList
              one
              friends={friends}
              picked={friend === undefined ? [] : [friend.personId]}
              locked={sending}
              noteOf={noteOf}
              onPick={({ person }) => {
                // The button stands at the foot, under a phone's keyboard.
                Keyboard.dismiss();
                setPicked(person);
                setTrouble(undefined);
              }}
              onInvite={onNoFriends}
            />
          </>
        )}
      </View>
    </CardSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing['3.5'], paddingTop: spacing[1] },
  foot: { gap: spacing[3] },
  grows: { flex: 1 },
  none: { position: 'absolute' },
  trouble: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
});
