import { useEffect, useEffectEvent, useLayoutEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { FootPill, PopIn, useDisplay } from '@knowscroll/ui';
import type { FollowEnd } from '../conversations/use-follow-end';
import type { useMessageJump } from '../conversations/use-message-jump';
import { useFoundHere, type FoundMessage } from './found-message';
import type { OpenFound } from './use-open-found';

/**
 * A message from a search, among the messages of its chat (D-511): it comes to the middle, is lit for a moment, and keeps the
 * words that were searched for marked. Once the light has gone there is a way back to the newest message, for as long as that
 * one is out of view.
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
  const { found, failed, again } = opening;
  const [placed, setPlaced] = useState<FoundMessage>();
  const place = useEffectEvent((message: FoundMessage) => {
    const row = jumper.rowOf(message.sequence);
    if (row === undefined) return;
    end.centre(row, under, () => {
      jumper.light(message.sequence);
      setPlaced(message);
    });
  });
  // Before the first picture, so the chat is never seen at another place.
  useLayoutEffect(() => {
    if (found !== undefined) place(found);
  }, [found]);
  const there = found !== undefined && placed === found;
  const atLatest = there && !end.away;
  const sawLatest = useEffectEvent(() => here?.sawLatest());
  useEffect(() => {
    if (atLatest) sawLatest();
  }, [atLatest]);
  const back = there && end.away && jumper.lit === undefined;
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
        <View accessibilityLiveRegion="polite">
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

const styles = StyleSheet.create({ foot: { alignItems: 'center', maxWidth: '92%', pointerEvents: 'box-none' } });
