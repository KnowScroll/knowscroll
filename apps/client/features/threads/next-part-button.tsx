import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { openPartWords, type AccountScope } from '@knowscroll/client-core';
import type { ThreadEpisode } from '@knowscroll/contracts';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon, PressScale, SlideIn, Text, useFocusRing, useTalkTheme, type IconName } from '@knowscroll/ui';

const SEEN = 'talk.threadButtonSeen';
/** The one time the words stand under the button: a little after the thread has opened, and for this long. */
const WORDS_COME_MS = 300;
const WORDS_STAY_MS = 4000;

/** Shows the button's words the first time a thread is opened on this device, for a few seconds. */
function useFirstTime(storage: AccountScope['storage']): boolean {
  const [first, setFirst] = useState(() => storage.get(SEEN) === undefined);
  useEffect(() => {
    if (!first) return;
    storage.set(SEEN, '1');
    const over = setTimeout(() => setFirst(false), WORDS_COME_MS + WORDS_STAY_MS);
    return () => clearTimeout(over);
  }, [first, storage]);
  return first;
}

function RoundButton({
  icon,
  label,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.button, { boxShadow: theme.send.shadow }, focus.style]}
      testID={testID}
    >
      <Icon name={icon} size={21} strokeWidth={2} color={universe.paper} />
    </PressScale>
  );
}

/** The Reel that is in the thread's player. */
export interface PlayingPart {
  readonly episode: ThreadEpisode;
  readonly playing: boolean;
  readonly onToggle: () => void;
}

/** "Pause Part 2", "Play Part 2". A thread about one Reel has no parts. */
export const playingPartWords = ({ episode: { part }, playing }: PlayingPart): string =>
  `${playing ? 'Pause' : 'Play'} ${part === undefined ? 'it' : `Part ${String(part)}`}`;

/** The same button while a Reel of the thread is in its player: it plays and pauses it. */
export function PlayingPartButton(player: PlayingPart) {
  return (
    <RoundButton
      icon={player.playing ? 'pause' : 'play'}
      label={playingPartWords(player)}
      onPress={player.onToggle}
      testID="playing-part"
    />
  );
}

/**
 * The round button of a thread (D-509): your next part, a book for a Scroll and a play mark for a Reel. The very first time
 * its words stand under it. They are only for the eye: they are the button's name.
 */
export function NextPartButton({
  episode,
  storage,
  onOpen,
}: {
  readonly episode: ThreadEpisode;
  readonly storage: AccountScope['storage'];
  readonly onOpen: () => void;
}) {
  const first = useFirstTime(storage);
  const words = openPartWords(episode);
  return (
    <View>
      <RoundButton icon={episode.kind === 'reel' ? 'play' : 'book'} label={words} onPress={onOpen} testID="next-part" />
      <SlideIn from="top" distance={10} delay={WORDS_COME_MS} show={first} style={styles.place}>
        <View aria-hidden pointerEvents="none" style={styles.words} testID="next-part-words">
          <View style={styles.arrow} />
          <Text variant="uiS" color={universe.ink} numberOfLines={1}>
            {words}
          </Text>
        </View>
      </SlideIn>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: universe.cobalt,
  },
  /** Under the button, and a little further to the right than it. */
  place: { position: 'absolute', top: 50, right: -2 },
  words: {
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing[3],
    borderRadius: radius.pill,
    backgroundColor: universe.paper,
    boxShadow: '0px 3px 0px 0px rgba(0,0,0,0.28)',
  },
  /** A small square on its corner: half of it looks out over the words and points at the button. */
  arrow: {
    position: 'absolute',
    top: -4,
    right: 18,
    width: 9,
    height: 9,
    backgroundColor: universe.paper,
    transform: [{ rotate: '45deg' }],
  },
});
