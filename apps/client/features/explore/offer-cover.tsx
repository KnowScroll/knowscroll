import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { EssayCover, StoryCover, useDisplay, type DrawnNeighbour } from '@knowscroll/ui';
import { readResume } from '../encounter/encounter-history';
import { useEncounterMetrics } from '../encounter/encounter-metrics';
import type { CoverHand, EncounterSession } from '../encounter/encounter-session';
import { storyFoot } from '../scroll/story-foot';
import { coverFigureOf, isEssayOffer } from './cover-figure';

/** What stands over the title of the next cover. A story has no such word. */
const kickerOf = (offer: CoverHand['offers'][number]): string =>
  'kicker' in offer.cover ? offer.cover.kicker : 'Next';

export interface OfferCoverProps {
  readonly scope: AccountScope;
  readonly session: EncounterSession;
  readonly hand: CoverHand;
  /** Which cover of the hand. */
  readonly index: number;
  readonly height: number;
  /** Nothing in it moves while something lies over it, and while it is only on its way in. */
  readonly paused: boolean;
}

/**
 * One cover of the hand. The cover on the screen, the ones that a finger brings in beside it and the one at the end of a Scroll are all
 * this, so that nothing changes when one of them takes its place.
 */
export function OfferCover({ scope, session, hand, index, height, paused }: OfferCoverProps) {
  const { reducedMotion } = useDisplay();
  const metrics = useEncounterMetrics();
  const insets = useSafeAreaInsets();
  const offer = hand.offers[index]!;
  const following = hand.offers[index + 1];
  // A Scroll read part of the way before opens where it was left, so its cover says Continue.
  const continues = readResume(scope, offer.assetId, offer.assetRevision)?.kind === 'scroll';
  if (isEssayOffer(offer))
    return (
      <EssayCover
        kicker={offer.cover.kicker}
        title={offer.metadata.title}
        dek={offer.metadata.summary}
        minutes={offer.cover.readingMinutes}
        figure={coverFigureOf(offer)}
        pictureStyle={offer.cover.pictureStyle}
        way={continues ? 'continue' : 'read'}
        position={{ index: index + 1, count: hand.offers.length }}
        next={following ? { kicker: kickerOf(following), title: following.metadata.title } : 'more'}
        onOpen={() => session.openCover()}
        onNext={() => session.nextCover()}
        {...(index > 0 ? { onPrevious: () => session.previousCover() } : {})}
        reducedMotion={reducedMotion}
        height={height}
        bottomInset={metrics.bottom}
      />
    );
  if (!('picture' in offer.cover)) return null;
  return (
    <StoryCover
      title={offer.metadata.title}
      dek={offer.metadata.summary}
      foot={storyFoot(offer.cover.readingMinutes)}
      picture={offer.cover.picture}
      paused={paused}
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
      previous={index > 0 ? { label: 'Previous cover', onPress: () => session.previousCover() } : undefined}
    />
  );
}

/** A cover for a frame to bring in. It is known already, so nothing is asked of the server for it, and it is not opened. */
export function coverBeside(props: Omit<OfferCoverProps, 'paused'>): DrawnNeighbour | undefined {
  const offer = props.hand.offers[props.index];
  return offer && { key: offer.offerId, whole: true, draw: () => <OfferCover {...props} paused /> };
}
