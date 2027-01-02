import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { StoryCover, type DrawnNeighbour } from '@knowscroll/ui';
import { readResume } from '../encounter/encounter-history';
import type { CoverHand, EncounterSession } from '../encounter/encounter-session';
import { storyFoot } from '../scroll/story-foot';
export interface OfferCoverProps {
  readonly scope: AccountScope;
  readonly session: EncounterSession;
  readonly hand: CoverHand;
  /** Which of its covers. */
  readonly index: number;
  /** Nothing in it moves while something lies over it, and while it is only on its way in. */
  readonly paused: boolean;
  readonly onPaleTop?: ((pale: boolean) => void) | undefined;
}

/**
 * One cover of the hand. The cover on the screen, the ones that a finger brings in beside it and the one at the end of a Scroll are all
 * this, so that nothing changes when one of them takes its place.
 */
export function OfferCover({ scope, session, hand, index, paused, onPaleTop }: OfferCoverProps) {
  const insets = useSafeAreaInsets();
  const offer = hand.offers[index]!;
  const following = hand.offers[index + 1];
  const before = index > 0 ? 'Previous cover' : hand.origin === undefined ? undefined : 'The one before';
  // A Scroll read part of the way before opens where it was left, so its cover says Continue.
  const continues = readResume(scope, offer.assetId, offer.assetRevision)?.kind === 'scroll';
  return (
    <StoryCover
      title={offer.metadata.title}
      dek={offer.metadata.summary}
      foot={storyFoot(offer.cover.readingMinutes)}
      picture={offer.cover.picture}
      paused={paused}
      safeTop={insets.top}
      onPaleTop={onPaleTop}
      open={{
        word: continues ? 'Continue' : 'Read',
        label: `${continues ? 'Continue' : 'Read'}: ${offer.metadata.title}`,
        onPress: () => session.openCover(),
      }}
      next={{
        label: following ? `Next cover: ${following.metadata.title}` : 'More covers',
        onPress: () => session.nextCover(),
      }}
      previous={before === undefined ? undefined : { label: before, onPress: () => session.previousCover() }}
    />
  );
}

/** A cover for a frame to bring in. It is known already, so nothing is asked of the server for it, and it is not opened. */
export function coverBeside(props: Omit<OfferCoverProps, 'paused' | 'onPaleTop'>): DrawnNeighbour | undefined {
  const offer = props.hand.offers[props.index];
  return offer && { key: offer.offerId, whole: true, draw: () => <OfferCover {...props} paused /> };
}
