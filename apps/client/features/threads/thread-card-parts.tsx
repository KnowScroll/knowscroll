import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { partLine, partTitle, placeDay, placeWords, waitingWords, type ThreadStanding } from '@knowscroll/client-core';
import type {
  PublicPersonRef,
  ThreadCall,
  ThreadEpisode,
  ThreadInvite,
  ThreadParticipant,
  ThreadPlace,
} from '@knowscroll/contracts';
import { opacity, radius, spacing, universe, youColour } from '@knowscroll/design-tokens';
import { CardButton, SwitchRow, Tag, Text, useFocusRing } from '@knowscroll/ui';
import { CardLabel, cardStyles, Question, WayOut } from '../conversations/name-card-parts';
import { PersonAvatar } from '../conversations/person-avatar';
import { CallChip } from './call-together';
import type { PlayingPart } from './next-part-button';
import { World } from './world';

/** What a thread's card shows and can do, for the card and the panel beside a desktop thread alike. */
export interface ThreadActions {
  readonly title: string;
  /** "A series · 3 parts". */
  readonly about: string;
  /** "You, Ravi Menon and Meera Iyer". */
  readonly people: string;
  readonly standing: ThreadStanding;
  readonly episodes: readonly ThreadEpisode[];
  readonly participants: readonly ThreadParticipant[];
  /** Friends who were invited after the thread began, and by whom (D-510). */
  readonly invites: readonly ThreadInvite[];
  readonly places: readonly ThreadPlace[];
  readonly calls: readonly ThreadCall[];
  readonly muted: boolean;
  /** The person's own "Hide where I am", and whether it can be changed now. Absent where nobody has a place. */
  readonly hiding:
    { readonly on: boolean; readonly busy: boolean; readonly onChange: (on: boolean) => void } | undefined;
  /** The Reel in the thread's player, while there is one. */
  readonly player?: PlayingPart | undefined;
  /** Reads or watches a part. */
  readonly onOpen: (episode: ThreadEpisode) => void;
  /** Opens the sheet of a part. */
  readonly onPart: (episode: ThreadEpisode) => void;
  /** Opens the call before a part. */
  readonly onCall: (part: number) => void;
  /** Offered once the thread has several branches (X04). */
  readonly onMap: (() => void) | undefined;
  readonly onMute: (muted: boolean) => void;
  /** Looks for words in this thread. */
  readonly onSearch: () => void;
  /** Opens the sheet that invites a friend. */
  readonly onInvite: () => void;
  readonly onLeave: () => void;
  readonly onReport: (person: PublicPersonRef) => void;
}

/** Does something that leaves the card; the card closes first. The panel stays, so there it is simply done. */
export type Leaving = (then: () => void) => void;

/** The others who are in a thread. Somebody who has not answered the invitation is only listed among the people. */
export const othersIn = (participants: readonly ThreadParticipant[]): readonly PublicPersonRef[] =>
  participants.filter(({ you, joined }) => !you && joined).map(({ person }) => person);

function PartRow({
  episode,
  size,
  chat,
  leaving,
}: {
  readonly episode: ThreadEpisode;
  readonly size: number;
  readonly chat: ThreadActions;
  readonly leaving: Leaving;
}) {
  const { standing, places, participants, calls, onPart, onCall } = chat;
  const focus = useFocusRing('onLight');
  const call = calls.find((entry) => entry.part === episode.part);
  const next = episode === standing.next;
  const line = partLine(episode, standing, places);
  const updated = episode.state === 'corrected';
  const people =
    episode.part === undefined
      ? othersIn(participants)
      : places.filter((place) => !place.you && place.part === episode.part).map((place) => place.person);
  const row = (
    <View style={styles.row}>
      <World
        paper
        episode={episode}
        size={size}
        here={episode === standing.here}
        done={standing.done(episode)}
        people={people}
      />
      <View style={cardStyles.grows}>
        <Text variant="ui" color={universe.ink} numberOfLines={3}>
          {partTitle(episode)}
          {next && episode.part !== undefined ? <View style={styles.dot} testID="part-next" /> : null}
        </Text>
        <Text variant="meta" color={universe.ink2}>
          {line}
        </Text>
      </View>
      {updated ? (
        <View>
          <Tag variant="corrected" label="Updated" />
        </View>
      ) : null}
    </View>
  );
  return (
    <View role="listitem" style={[styles.part, cardStyles.ruled]} testID={`part-row-${episode.assetId}`}>
      <View style={cardStyles.grows}>
        {episode.state === 'unavailable' ? (
          <View style={styles.gone}>{row}</View>
        ) : (
          <Pressable
            {...focus.props}
            accessibilityRole="button"
            accessibilityLabel={[partTitle(episode), line, updated ? 'Updated' : undefined].filter(Boolean).join('. ')}
            aria-haspopup="dialog"
            onPress={() => onPart(episode)}
            style={({ pressed }) => [styles.press, pressed ? styles.pressed : null, focus.style]}
          >
            {row}
          </Pressable>
        )}
      </View>
      {/* Beside the row and not in it: a press on the chip opens the call, not the part. */}
      {call === undefined ? null : <CallChip call={call} onOpen={() => leaving(() => onCall(call.part))} />}
    </View>
  );
}

/** Every part with who is there and its call, then the person's own "Hide where I am". */
export function PartList({
  size,
  leaving,
  ...chat
}: ThreadActions & { readonly size: number; readonly leaving: Leaving }) {
  const { episodes, hiding, onMap } = chat;
  const label = episodes.some(({ part }) => part !== undefined) ? 'Parts' : 'What it is about';
  return (
    <View>
      <CardLabel>{label}</CardLabel>
      <View role="list" accessibilityLabel={label}>
        {episodes.map((episode) => (
          <PartRow key={episode.assetId} episode={episode} size={size} chat={chat} leaving={leaving} />
        ))}
      </View>
      {onMap === undefined ? null : (
        <CardButton kind="quiet" label="Map" onPress={() => leaving(onMap)} testID="thread-map-button" />
      )}
      {hiding === undefined ? null : (
        <SwitchRow
          label="Hide where I am"
          description="Others won’t see which part you’re on"
          on={hiding.on}
          disabled={hiding.busy}
          onChange={hiding.onChange}
        />
      )}
    </View>
  );
}

/** Everyone in the thread and where each of them says they are: a part and a day, never a time (D-065). */
export function PeopleList({
  participants,
  invites,
  places,
  total,
  size,
  now,
}: Pick<ThreadActions, 'participants' | 'invites' | 'places'> & {
  readonly total: number;
  readonly size: number;
  readonly now: Date;
}) {
  const own = participants.find(({ you }) => you)?.person.personId;
  return (
    <View>
      <CardLabel>People</CardLabel>
      <View role="list" accessibilityLabel="People in this thread" testID="thread-people">
        {participants.map((participant) => {
          const { person, you, role, joined } = participant;
          const place = places.find((entry) => entry.person.personId === person.personId);
          return (
            <View key={person.personId} role="listitem" style={[styles.row, styles.person, cardStyles.ruled]}>
              <View style={joined ? null : styles.waiting}>
                <PersonAvatar person={person} you={you} size={size} />
              </View>
              <View style={cardStyles.grows}>
                <View style={styles.named}>
                  <Text variant="ui" color={universe.ink} numberOfLines={1} style={cardStyles.grows}>
                    {you ? 'You' : person.displayName}
                  </Text>
                  {role === 'starter' ? (
                    <Tag label="Started it" />
                  ) : joined ? null : (
                    <Tag variant="part" label="Invited" />
                  )}
                </View>
                <Text variant="meta" color={universe.ink2} testID="person-place">
                  {place === undefined
                    ? (waitingWords(participant, invites, own) ?? `@${person.handle}`)
                    : `${placeWords(place, total)} · ${placeDay(place.day, now)}`}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export type AskingAbout = 'leave' | 'report' | undefined;

/** The ways out of a thread. Leaving asks once; a report is about one person, so it asks who. */
export function ThreadWaysOut({
  asking,
  onAsk,
  participants,
  onLeave,
  onReport,
}: Pick<ThreadActions, 'participants' | 'onLeave' | 'onReport'> & {
  readonly asking: AskingAbout;
  readonly onAsk: (asking: AskingAbout) => void;
}) {
  const others = othersIn(participants);
  const cancel = <CardButton wide kind="quiet" label="Cancel" onPress={() => onAsk(undefined)} />;
  if (asking === 'leave')
    return (
      <Question
        key="leave"
        words="Leave this thread? What you wrote stays, and you can only come back if someone invites you again."
      >
        <CardButton wide kind="danger" label="Leave thread" onPress={onLeave} />
        {cancel}
      </Question>
    );
  if (asking === 'report' && others.length > 0)
    return (
      <Question key="report" words="Who is it about? Nobody in the thread is told.">
        {others.map((person) => (
          <CardButton
            key={person.personId}
            wide
            label={person.displayName}
            accessibilityLabel={`Report ${person.displayName}`}
            onPress={() => onReport(person)}
          />
        ))}
        {cancel}
      </Question>
    );
  return (
    <View>
      <WayOut icon="leave" label="Leave thread" last={others.length === 0} onPress={() => onAsk('leave')} />
      {others.length === 0 ? null : <WayOut icon="flag" label="Report" last onPress={() => onAsk('report')} />}
    </View>
  );
}

/** The panel's card state: which question is open. */
export const useAsking = () => useState<AskingAbout>();

const styles = StyleSheet.create({
  part: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['3.5'] },
  gone: { paddingVertical: spacing[3] },
  press: { minHeight: 52, paddingVertical: spacing[3] },
  pressed: { backgroundColor: universe.paper2 },
  person: { minHeight: 52, paddingVertical: spacing[3] },
  /** Somebody who has not answered yet is not quite there. */
  waiting: { opacity: opacity.disabled },
  /** The tag is beside the name, so where the person is has the whole width under it. */
  named: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  /** The part that comes next for you. Its line says so too. */
  dot: {
    width: 8,
    height: 8,
    marginLeft: spacing[2],
    borderRadius: radius.pill,
    backgroundColor: youColour.face,
    boxShadow: `0px 0px 0px 1.5px ${universe.ink}`,
  },
});
