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
import { borderWidth, content, elevation, radius, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, printedSurface, Text } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { BandTag } from './identity/band-tag';
import { RoomBand } from './identity/room-band';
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
export function MatchInviteCard({ scope, invite }: { readonly scope: AccountScope; readonly invite: MatchInvite }) {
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
    <View
      role="region"
      aria-label={`A room for you: ${room.name}`}
      style={styles.card}
      testID="match-invite"
      {...printedSurface()}
    >
      <RoomBand identity={{ kit: room.look }} style={styles.art}>
        <BandTag label="New room" />
      </RoomBand>
      <View style={styles.body}>
        <Text variant="monoXs" color={content.ink2}>
          Matched by KnowScroll
        </Text>
        <Text variant="monoXs" color={content.ink2} testID="match-invite-headline">
          {inviteHeadline(room)}
        </Text>
        <Text variant="heading" heading={3}>
          {room.name}
        </Text>
        <Text variant="bodyS">{room.description}</Text>
        <View style={styles.faces}>
          <View style={styles.stack} aria-hidden>
            {room.yesPeople.map((person) => (
              <PersonAvatar key={person.personId} person={person} size={28} />
            ))}
            {Array.from({ length: Math.max(0, room.readers - room.yes) }, (_, index) => (
              <View key={index} style={styles.empty} />
            ))}
          </View>
          <Text variant="metaS" color={content.ink2} style={styles.facesWords}>
            {inviteWhoIsIn(invite)}
          </Text>
        </View>
        {room.residents.length === 0 ? null : (
          <View style={styles.residents}>
            <Text variant="monoXs" color={content.ink2} heading={3}>
              Living here
            </Text>
            <View role="list" accessibilityLabel="Living here">
              {room.residents.map((resident) => (
                <ResidentRow key={resident.residentId} resident={resident} kit={room.look} />
              ))}
            </View>
          </View>
        )}
        {notice === undefined ? null : (
          <Banner kind="error" lead={failureNotice[notice].lead} message={failureNotice[notice].message} />
        )}
        {line === undefined ? null : (
          <Text variant="bodyS" testID="match-invite-line">
            {line}
          </Text>
        )}
        {waiting && line === undefined ? (
          <Text variant="bodyS" testID="match-invite-waiting">
            You said yes. The room opens when a second reader does.
          </Text>
        ) : null}
        <View style={styles.actions}>
          {waiting || line !== undefined ? null : (
            <View style={styles.action}>
              <Button
                label="Join the room"
                variant="primary"
                fullWidth
                busy={answering === 'yes'}
                busyLabel="Joining"
                disabled={answering === 'no'}
                onPress={() => void answer('yes')}
                testID="match-invite-join"
              />
            </View>
          )}
          <View style={styles.action}>
            <Button
              label="Not now"
              fullWidth
              busy={answering === 'no'}
              busyLabel="Putting away"
              disabled={answering === 'yes'}
              onPress={() => void answer('no')}
              testID="match-invite-no"
            />
          </View>
        </View>
        <Text variant="metaS" color={content.ink2}>
          {lastsWords(invite)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing[4],
    overflow: 'hidden',
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.panel,
    backgroundColor: content.paper,
    boxShadow: elevation.hint,
  },
  art: { minHeight: 88, padding: spacing[3] },
  body: { gap: spacing[2], padding: spacing[4] },
  faces: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  stack: { flexDirection: 'row', gap: spacing[1] },
  facesWords: { flex: 1, minWidth: 0 },
  empty: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: borderWidth.hairline,
    borderColor: content.rule,
    backgroundColor: content.paper2,
  },
  residents: {
    gap: spacing[1],
    paddingTop: spacing[2],
    borderTopWidth: borderWidth.hairline,
    borderTopColor: content.rule,
  },
  actions: { flexDirection: 'row', gap: spacing[3], paddingTop: spacing[1] },
  action: { flex: 1 },
});
