import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { story } from '@knowscroll/design-tokens';
import { EssayCover, StoryCover, SwipeFrame, Text, useDisplay, waysOf, type SwipeHandle } from '@knowscroll/ui';
import { useEncounterMetrics } from '../encounter/encounter-metrics';
import { readResume } from '../encounter/encounter-history';
import type { CoverHand, EncounterSession, EncounterState } from '../encounter/encounter-session';
import { storyFoot } from '../scroll/story-foot';
import { coverFigureOf, isEssayOffer } from './cover-figure';
import { useCoverKeys } from './cover-keys';
import { OpeningLine } from './opening-line';

/** What stands over the title of the next cover. A story has no such word. */
const kickerOf = (offer: CoverHand['offers'][number]): string =>
  'kicker' in offer.cover ? offer.cover.kicker : 'Next';

/**
 * Explore's hand of covers (#745): one Scroll at a time, opened only when the person taps it. Turning to the next
 * cover, asking for more and going back are all moves of the encounter session; this view draws the cover in a frame
 * that follows the finger (D-531) and binds the web's keys to the same moves. A cover swiped past is not opened.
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
  const { reducedMotion } = useDisplay();
  const metrics = useEncounterMetrics();
  const insets = useSafeAreaInsets();
  const root = useRef<ComponentRef<typeof View>>(null);
  const swipe = useRef<SwipeHandle>(null);
  const [height, setHeight] = useState(0);
  const offer = hand.offers[hand.index]!;
  const following = hand.offers[hand.index + 1];
  // While a cover opens or more covers are on their way, the cover stays where it is and takes no more moves.
  const waiting = state.phase !== 'covers';
  const moves = foreground && !waiting && !state.overlay;
  useCoverKeys(root, moves, {
    onGo: (way) => swipe.current?.go(way),
    onOpen: () => session.openCover(),
    onBack: () => session.back(),
  });
  // A Scroll read part of the way before opens where it was left, so its cover says Continue.
  const continues = readResume(scope, offer.assetId, offer.assetRevision)?.kind === 'scroll';
  const position = { index: hand.index + 1, count: hand.offers.length };
  return (
    <View
      ref={root}
      style={styles.fill}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      testID="cover-feed"
    >
      {/* The cover's content ends where the floating tab bar begins, so its strip and Read button are never under it. */}
      {height > metrics.bottom ? (
        <SwipeFrame
          ref={swipe}
          ways={waysOf({ on: 'cover', hasBefore: hand.index > 0 })}
          itemKey={offer.offerId}
          enabled={moves}
          onMove={(move) => (move === 'topic-before' ? session.previousCover() : session.nextCover())}
          swapsInPlace
          wheelTurns
          foot={metrics.bottom}
          {...(isEssayOffer(offer) ? {} : { ground: story.colour.ground })}
          testID="cover-swipe"
        >
          {isEssayOffer(offer) ? (
            <EssayCover
              kicker={offer.cover.kicker}
              title={offer.metadata.title}
              dek={offer.metadata.summary}
              minutes={offer.cover.readingMinutes}
              figure={coverFigureOf(offer)}
              pictureStyle={offer.cover.pictureStyle}
              way={continues ? 'continue' : 'read'}
              position={position}
              next={following ? { kicker: kickerOf(following), title: following.metadata.title } : 'more'}
              onOpen={() => session.openCover()}
              onNext={() => session.nextCover()}
              {...(hand.index > 0 ? { onPrevious: () => session.previousCover() } : {})}
              reducedMotion={reducedMotion}
              height={height}
              bottomInset={metrics.bottom}
            />
          ) : 'picture' in offer.cover ? (
            <StoryCover
              key={offer.offerId}
              title={offer.metadata.title}
              dek={offer.metadata.summary}
              foot={storyFoot(offer.cover.readingMinutes)}
              picture={offer.cover.picture}
              paused={!foreground}
              safeTop={insets.top}
              open={{
                word: continues ? 'Continue' : 'Read',
                label: `${continues ? 'Continue' : 'Read'}: ${offer.metadata.title}`,
                onPress: () => session.openCover(),
              }}
              next={{
                label: following ? `Next cover: ${following.metadata.title}` : 'More covers',
                onPress: () => session.nextCover(),
              }}
              previous={
                hand.index > 0 ? { label: 'Previous cover', onPress: () => session.previousCover() } : undefined
              }
            />
          ) : null}
        </SwipeFrame>
      ) : null}
      <View style={styles.announcer} accessibilityLiveRegion="polite">
        <Text variant="uiS">{`Cover ${String(position.index)} of ${String(position.count)}: ${offer.metadata.title}`}</Text>
      </View>
      {waiting ? (
        <OpeningLine label={state.phase === 'activating' ? 'Opening the Scroll' : 'Finding more covers'} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  // Heard by a screen reader as the cover changes, never seen: the cover itself shows the same words.
  announcer: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
