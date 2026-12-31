import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { story } from '@knowscroll/design-tokens';
import { ComingPanel, SwipeFrame, Text, waysOf, type SwipeHandle } from '@knowscroll/ui';
import { useEncounterMetrics } from '../encounter/encounter-metrics';
import type { CoverHand, EncounterSession, EncounterState } from '../encounter/encounter-session';
import { useStatusIcons } from '../shell/status-icons';
import { useCoverKeys } from './cover-keys';
import { coverBeside, OfferCover } from './offer-cover';
import { OpeningLine } from './opening-line';

/**
 * Explore's covers (#745): one Scroll at a time, opened only when the person taps it. Turning to the next cover, asking
 * for more and going back are all moves of the encounter session; this view draws the cover in a frame that follows the
 * finger (D-531) and binds the web's keys to the same moves. A cover swiped past is not opened, and it stays there to go
 * back to; before the first of them comes what they were dealt over (D-541).
 */
export function CoverFeed({
  scope,
  session,
  state,
  hand,
  foreground,
}: {
  readonly scope: AccountScope;
  readonly session: EncounterSession;
  readonly state: EncounterState;
  readonly hand: CoverHand;
  readonly foreground: boolean;
}) {
  const metrics = useEncounterMetrics();
  const root = useRef<ComponentRef<typeof View>>(null);
  const swipe = useRef<SwipeHandle>(null);
  const [height, setHeight] = useState(0);
  const offer = hand.offers[hand.index]!;
  // While a cover opens or more covers are on their way, the cover stays where it is and takes no more moves.
  const waiting = state.phase !== 'covers';
  const moves = foreground && !waiting && !state.overlay;
  useCoverKeys(root, moves, {
    onGo: (way) => swipe.current?.go(way),
    onOpen: () => session.openCover(),
    onBack: () => session.back(),
  });
  const [paleTop, setPaleTop] = useState(false);
  useStatusIcons(paleTop ? 'dark' : 'light');
  const drawn = { scope, session, hand };
  const under = hand.origin === undefined ? undefined : state.entry?.offer.metadata.title;
  return (
    <View
      ref={root}
      style={styles.fill}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      testID="cover-feed"
    >
      {/* Drawn once its height is known. The cover fills it, and the tab bar floats over its dark foot. */}
      {height > metrics.bottom ? (
        <SwipeFrame
          ref={swipe}
          ways={waysOf({ on: 'cover', hasBefore: hand.index > 0 || hand.origin !== undefined })}
          itemKey={offer.offerId}
          enabled={moves}
          onMove={(move) => (move === 'topic-before' ? session.previousCover() : session.nextCover())}
          beside={{
            up: coverBeside({ ...drawn, index: hand.index + 1 }) ?? {
              key: 'more',
              draw: () => <ComingPanel title="Something new" />,
            },
            down:
              coverBeside({ ...drawn, index: hand.index - 1 }) ??
              (under === undefined
                ? undefined
                : { key: 'under', draw: () => <ComingPanel title={under} wordsAt="foot" foot={metrics.bottom} /> }),
          }}
          swapsInPlace
          wheelTurns
          foot={metrics.bottom}
          ground={story.colour.ground}
          testID="cover-swipe"
        >
          <OfferCover {...drawn} index={hand.index} paused={!foreground} onPaleTop={setPaleTop} />
        </SwipeFrame>
      ) : null}
      <View style={styles.announcer} accessibilityLiveRegion="polite">
        <Text variant="uiS">{`Cover ${String(hand.index + 1)} of ${String(hand.offers.length)}: ${offer.metadata.title}`}</Text>
      </View>
      {waiting ? <OpeningLine label={waitingFor(state)} /> : null}
    </View>
  );
}

/** After the last Scroll a Reel comes, and it opens at once. */
function waitingFor({ phase, outcome }: EncounterState): string {
  if (phase !== 'activating') return 'Finding more covers';
  const reel = outcome?.status === 'ready' && outcome.offer.metadata.kind === 'reel';
  return reel ? 'Opening a Reel' : 'Opening the Scroll';
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  // Heard by a screen reader as the cover changes, never seen: the cover itself shows the same words.
  announcer: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
