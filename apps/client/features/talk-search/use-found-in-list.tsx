import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { FootPill, PopIn, ScreenReaderOnly, Text, useDisplay, useFocusOnMount } from '@knowscroll/ui';
import { spacing } from '@knowscroll/design-tokens';
import type { FollowEnd } from '../conversations/use-follow-end';
import type { useMessageJump } from '../conversations/use-message-jump';
import { useFoundHere, type FoundMessage } from './found-message';
import type { OpenFound } from './use-open-found';

/**
 * A message from a search, among the messages of its chat (D-511): it comes to the middle, is lit for a moment, and keeps the
 * words that were searched for marked. Once the light has gone there is a way back to the newest message, for as long as that
 * one is out of view. A page that was opened for the message gives it the focus, so a screen reader goes on from there; a chat
 * that was open already says so, and the focus stays in the results.
 */
export function useFoundInList({
  opening,
  end,
  jumper,
  under,
}: {
  readonly opening: OpenFound;
  readonly end: FollowEnd;
  readonly jumper: Pick<ReturnType<typeof useMessageJump>, 'rowOf' | 'light' | 'lit'>;
  /** How much of the top is under a see-through header. */
  readonly under: number;
}): {
  /** What to mark in the words of this message. */
  readonly wordsIn: (sequence: number) => string | undefined;
  /** What stands over the foot of the messages. */
  readonly foot: ReactNode;
} {
  const here = useFoundHere();
  const { reducedMotion } = useDisplay();
  const { found, fresh, failed, again } = opening;
  const [placed, setPlaced] = useState<FoundMessage>();
  const at = useRef<HostInstance>(null);
  const place = useEffectEvent((message: FoundMessage) => {
    const row = jumper.rowOf(message.sequence);
    if (row === undefined) return;
    end.centre(row, under, () => {
      jumper.light(message.sequence);
      at.current = row;
      setPlaced(message);
    });
  });
  // Before the first picture, so the chat is never seen at another place.
  useLayoutEffect(() => {
    if (found !== undefined) place(found);
  }, [found]);
  const there = found !== undefined && placed === found;
  useFocusOnMount(at, there && fresh, false);
  // What was looked for may not have come: then the chat stands where it stood, which can be far back too.
  const atLatest = (there || failed) && !end.away;
  const sawLatest = useEffectEvent(() => here?.sawLatest());
  useEffect(() => {
    if (atLatest) sawLatest();
  }, [atLatest]);
  const back = (there || failed) && end.away && jumper.lit === undefined;
  return {
    wordsIn: (sequence) => (found?.sequence === sequence ? found.words : undefined),
    foot: (
      <View style={styles.foot}>
        <PopIn show={back}>
          <FootPill
            icon="chevronDown"
            label="Back to latest"
            onPress={() => {
              end.toLatest(!reducedMotion);
              here?.backToLatest();
            }}
            testID="back-to-latest"
          />
        </PopIn>
        {/* Always there: a screen reader only hears what changes in a place it already knows. */}
        <View accessibilityLiveRegion="polite" style={styles.said}>
          <ScreenReaderOnly>
            <Text variant="meta">{there && !fresh ? 'The chat is at that message now.' : ''}</Text>
          </ScreenReaderOnly>
          <PopIn show={failed}>
            <FootPill
              icon="retry"
              label="Couldn’t open that message. Try again"
              onPress={again}
              testID="found-failed"
            />
          </PopIn>
        </View>
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  foot: { alignItems: 'center', maxWidth: '92%', pointerEvents: 'box-none' },
  said: { paddingTop: spacing[1], pointerEvents: 'box-none' },
});
