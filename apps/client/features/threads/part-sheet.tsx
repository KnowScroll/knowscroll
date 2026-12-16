import { StyleSheet, View } from 'react-native';
import { openPartWords, partAbout, partLine, type ThreadStanding } from '@knowscroll/client-core';
import type { PublicPersonRef, ThreadCall, ThreadEpisode, ThreadPlace } from '@knowscroll/contracts';
import { spacing, universe } from '@knowscroll/design-tokens';
import { Banner, CardButton, CardSheet, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { CallChip } from './call-together';
import { World } from './world';

const WORLD = 116;

/** What Share a moment does: of the Reel that is open it is the bit it is at; any other part is opened first. */
export const momentWords = ({ part }: Pick<ThreadEpisode, 'part'>, open: boolean): string =>
  open
    ? 'Post the bit you’re watching'
    : `Open ${part === undefined ? 'it' : `Part ${String(part)}`} and pick a bit to post`;

export interface PartSheetProps {
  readonly visible: boolean;
  readonly episode: ThreadEpisode;
  /** How many parts the thread has. */
  readonly total: number;
  readonly standing: ThreadStanding;
  readonly places: readonly ThreadPlace[];
  /** The others in the thread: in a thread about one thing they are all on its world. */
  readonly others: readonly PublicPersonRef[];
  /** It is the Reel in the thread's player. */
  readonly playing?: boolean;
  /** The call before this part, when it has one. */
  readonly call: ThreadCall | undefined;
  /** Where a part is read. Nothing for a Reel, which plays in the thread. */
  readonly hrefOf: (episode: ThreadEpisode) => string | undefined;
  readonly onClose: () => void;
  readonly onOpen: (episode: ThreadEpisode) => void;
  readonly onMoment: (episode: ThreadEpisode) => void;
  readonly onCall: (part: number) => void;
}

/** One part of a thread (D-509): its world, what it is, who is on it, and what can be done with it. */
export function PartSheet({
  visible,
  episode,
  total,
  standing,
  places,
  others,
  playing = false,
  call,
  hrefOf,
  onClose,
  onOpen,
  onMoment,
  onCall,
}: PartSheetProps) {
  const { part, kind, title } = episode;
  const there = places.filter((place) => place.part === part);
  const leaving = (then: () => void) => closeThen(onClose, then);
  return (
    <CardSheet
      visible={visible}
      label={title}
      onClose={onClose}
      testID="part-sheet"
      head={
        <View style={styles.head}>
          <World
            paper
            episode={episode}
            size={WORLD}
            here={episode.assetId === standing.here.assetId}
            done={standing.done(episode)}
            people={part === undefined ? others : there.filter(({ you }) => !you).map(({ person }) => person)}
          />
          <Text variant="label" color={universe.ink2} align="center" style={styles.about}>
            {partAbout(episode, total)}
          </Text>
          <Text variant="heading" heading={2} color={universe.ink} align="center">
            {title}
          </Text>
          {part === undefined ? null : (
            <Text variant="notice" color={universe.ink2} align="center" testID="part-people">
              {partLine(episode, { ...standing, next: undefined }, places)}
            </Text>
          )}
          {call === undefined ? null : <CallChip call={call} onOpen={() => leaving(() => onCall(call.part))} />}
        </View>
      }
    >
      <View style={styles.body}>
        {episode.state === 'corrected' ? (
          <Banner kind="corrected" lead="Updated." message="You will see the current version." />
        ) : null}
        <CardButton
          wide
          kind="main"
          icon={kind === 'reel' ? 'play' : 'book'}
          label={openPartWords(episode)}
          href={hrefOf(episode)}
          onPress={() => leaving(() => onOpen(episode))}
        />
        <View style={styles.moment}>
          <CardButton
            wide
            kind="quiet"
            icon="shareMoment"
            label="Share a moment"
            onPress={() => leaving(() => onMoment(episode))}
          />
          <Text variant="meta" color={universe.ink2} align="center">
            {`${momentWords(episode, playing)}.`}
          </Text>
        </View>
      </View>
    </CardSheet>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: spacing['1.5'], paddingTop: spacing[4] },
  about: { marginTop: spacing[3] },
  body: { gap: spacing[2], paddingTop: spacing[4], paddingBottom: spacing[3] },
  moment: { alignItems: 'stretch' },
});
