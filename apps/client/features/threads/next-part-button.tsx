import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { openPartWords, type AccountScope } from '@knowscroll/client-core';
import type { ThreadEpisode } from '@knowscroll/contracts';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon, PressScale, SlideIn, Text, useFocusRing, useTalkTheme } from '@knowscroll/ui';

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
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const first = useFirstTime(storage);
  const words = openPartWords(episode);
  return (
    <View>
      <PressScale
        {...focus.props}
        accessibilityRole="button"
        accessibilityLabel={words}
        onPress={onOpen}
        style={[styles.button, { boxShadow: theme.send.shadow }, focus.style]}
        testID="next-part"
      >
        <Icon name={episode.kind === 'reel' ? 'play' : 'book'} size={21} strokeWidth={2} color={universe.paper} />
      </PressScale>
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
