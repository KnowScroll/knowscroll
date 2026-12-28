import type { Move } from '@knowscroll/ui';
import { continuationIntent, reelContinuations } from './continuation-intent';
import type { EncounterEntry } from './encounter-history';
import type { EncounterSession } from './encounter-session';

/**
 * What a swipe on a Reel of the feed does, or the key or button that says the same. The one before is the Reel as it was left, so
 * it is Back: nothing is asked of the server, and nothing is marked as opened a second time.
 */
export function moveFromReel(session: EncounterSession, entry: EncounterEntry, move: Move): void {
  const { next, previous } = reelContinuations(entry.context.continuations);
  switch (move) {
    case 'next-topic':
    case 'onwards':
      session.navigate({ mode: 'vertical', direction: 'next' });
      return;
    case 'topic-before':
    case 'back':
      session.back();
      return;
    case 'next-part':
      if (next) session.navigate(continuationIntent(next));
      return;
    case 'previous-part':
      if (previous) session.navigate(continuationIntent(previous, 'previous'));
  }
}
