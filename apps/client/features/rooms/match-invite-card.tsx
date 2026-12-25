import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  INVITE_CLOSED_LINE,
  INVITE_FULL_LINE,
  INVITE_LIMIT_LINE,
  TALK_QUERY_KEY,
  answerMatchInvite,
  inviteHeadline,
  inviteLine,
  inviteWhoIsIn,
  type AccountScope,
} from '@knowscroll/client-core';
import type { MatchInvite } from '@knowscroll/contracts';
import { borderWidth, spacing, universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { InviteAnswers, InviteCard } from '../conversations/invite-card';
import { PersonAvatar } from '../conversations/person-avatar';
import { RoomEmblem } from './identity/room-emblem';
import { ResidentRow } from './resident-row';
import { roomHref } from './room-links';

const DAY_MS = 86_400_000;

const failureNotice = {
  unavailable: { lead: 'This invitation isn’t available any more.', message: 'It lapsed, or the room is gone.' },
  offline: { lead: 'Couldn’t reach KnowScroll.', message: 'Nothing changed. Try again.' },
  failed: { lead: 'Couldn’t answer this invitation.', message: 'Nothing changed. Try again.' },
  limit_reached: { lead: 'You can’t join this one yet.', message: INVITE_LIMIT_LINE },
} as const;

/** "The invite lasts 3 days": from the invitation itself, so a world with another length says its own. */
function lastsWords(invite: MatchInvite): string {
  const days = Math.max(1, Math.round((Date.parse(invite.expiresAt) - Date.parse(invite.sentAt)) / DAY_MS));
  return `The invite lasts ${String(days)} ${days === 1 ? 'day' : 'days'}. Nobody sees why you were matched.`;
}

/**
 * The card in Talk for a room KnowScroll matched the person into (V6_P02), above the list like a thread invitation. It shows only what
 * the room itself says: its name and sentence, how many readers were invited, who has said yes, and who lives there. It never says
 * why anyone was matched. "Join the room" says yes and opens the room's # general when it is open; when the room waits for a second
 * yes the card says the yes is kept. A room that is full, or that someone in it is in a block with the person, says so in words
 * ("This room is full now", "This room is no longer open to you": never who, never which way) in place of the Join button, and a yes
 * that finds that out says it too. "Not now" puts the card away, and a retry after an unknown outcome is the same answer.
 */
export function MatchInviteCard({
  scope,
  invite,
  level = 2,
}: {
  readonly scope: AccountScope;
  readonly invite: MatchInvite;
  /** The level of its heading, the same as the groups of the list under it. */
  readonly level?: 2 | 3;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [answering, setAnswering] = useState<'yes' | 'no'>();
  const [away, setAway] = useState(false);
  // What the room is to the person: from the card, and from an answer that found out more (the room filled, or a block).
  const [found, setFound] = useState<'full' | 'closed_to_you'>();
  const [waiting, setWaiting] = useState(invite.answer === 'yes');
  const [notice, setNotice] = useState<keyof typeof failureNotice>();
  const mounted = useRef(true);
  const { room } = invite;
  const line = found === 'closed_to_you' ? INVITE_CLOSED_LINE : found === 'full' ? INVITE_FULL_LINE : inviteLine(room);

  const answer = async (wanted: 'yes' | 'no') => {
    if (answering !== undefined) return;
    setAnswering(wanted);
    setNotice(undefined);
    const outcome = await answerMatchInvite(scope, invite.inviteId, wanted);
    if (outcome.kind === 'ended' || !mounted.current) return;
    setAnswering(undefined);
    if (outcome.kind === 'done') {
      if (wanted === 'no') setAway(true);
      else if (outcome.joined && outcome.roomId !== undefined) router.push(roomHref(outcome.roomId));
      else if (outcome.notJoined === 'full' || outcome.notJoined === 'closed_to_you') {
        setFound(outcome.notJoined);
        setWaiting(false);
      } else setWaiting(true);
    } else setNotice(outcome.kind);
    // The card goes when the invitation does, and the room appears in the list once the person is in: read Talk again.
    if (outcome.kind === 'done' || outcome.kind === 'unavailable')
      void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY) });
  };

  if (away) return null;
  return (
    <InviteCard label={`A room for you: ${room.name}`} tag="New room" from={inviteHeadline(room)} testID="match-invite">
      <View style={styles.about}>
        <RoomEmblem kit={room.look} size={46} />
        <Text variant="title" heading={level} color={universe.ink} style={styles.name}>
          {room.name}
        </Text>
      </View>
      <Text variant="notice" color={universe.ink}>
        {room.description}
      </Text>
      <View style={styles.faces}>
        <View style={styles.stack} aria-hidden>
          {room.yesPeople.map((person) => (
            <PersonAvatar key={person.personId} person={person} size={26} />
          ))}
          {Array.from({ length: Math.max(0, room.readers - room.yes) }, (_, index) => (
            <View key={index} style={styles.empty} />
          ))}
        </View>
        <Text variant="meta" color={universe.ink2} style={styles.facesWords}>
          {inviteWhoIsIn(invite)}
        </Text>
      </View>
      {room.residents.length === 0 ? null : (
        <View>
          <Text variant="monoXs" color={universe.ink2} heading={level === 2 ? 3 : undefined}>
            Living here
          </Text>
          <View role="list" accessibilityLabel="Living here">
            {room.residents.map((resident) => (
              <ResidentRow key={resident.residentId} resident={resident} kit={room.look} />
            ))}
          </View>
        </View>
      )}
      {line === undefined ? null : (
        <Text variant="bodyS" color={universe.ink} testID="match-invite-line">
          {line}
        </Text>
      )}
      {waiting && line === undefined ? (
        <Text variant="bodyS" color={universe.ink} testID="match-invite-waiting">
          You said yes. The room opens when a second reader does.
        </Text>
      ) : null}
      <InviteAnswers
        join={waiting || line !== undefined ? undefined : { label: 'Join the room', testID: 'match-invite-join' }}
        notNowTestID="match-invite-no"
        answering={answering}
        notice={notice === undefined ? undefined : failureNotice[notice]}
        onAnswer={(said) => void answer(said)}
      />
      <Text variant="meta" color={universe.ink2}>
        {lastsWords(invite)}
      </Text>
    </InviteCard>
  );
}

const styles = StyleSheet.create({
  about: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  name: { flex: 1, minWidth: 0 },
  faces: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  stack: { flexDirection: 'row', gap: spacing[1] },
  facesWords: { flex: 1, minWidth: 0 },
  empty: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: borderWidth.hairline,
    borderColor: 'rgba(21,48,42,0.14)',
    backgroundColor: universe.paper2,
  },
});
