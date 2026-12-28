import { useRouter } from 'expo-router';
import type { AccountScope } from '@knowscroll/client-core';
import type { Move } from '@knowscroll/ui';
import { reelContinuations, type ReadyContinuation, type ReelContinuations } from '../encounter/continuation-intent';
import { useOpenedContext } from '../encounter/use-format-siblings';

const none: ReelContinuations = { next: undefined, previous: undefined };

/** What a Reel opened by its address can move to: back, something new in Explore, and the parts the server admitted for it. */
export interface ReelAddressMoves {
  readonly continuations: ReelContinuations;
  readonly goBack: () => void;
  readonly go: (state: ReadyContinuation) => void;
  readonly onMove: (move: Move) => void;
}

/**
 * There is no feed here, so a part is the address of the Reel it names (as on `/scroll/<id>`, `useAddressMoves`), and something new
 * is Explore. Until the context arrives, and when it fails, there are no parts to go to.
 */
export function useReelAddressMoves(scope: AccountScope, exposureId: string): ReelAddressMoves {
  const router = useRouter();
  const { data } = useOpenedContext(scope, exposureId);
  const continuations = data === undefined ? none : reelContinuations(data.continuations);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/explore'));
  const go = ({ metadata, target }: ReadyContinuation) => router.push(`/${metadata.kind}/${target.assetId}`);
  const onMove = (move: Move) => {
    switch (move) {
      case 'next-topic':
      case 'onwards':
        router.navigate('/explore');
        return;
      case 'topic-before':
      case 'back':
        goBack();
        return;
      case 'next-part':
        if (continuations.next) go(continuations.next);
        return;
      case 'previous-part':
        if (continuations.previous) go(continuations.previous);
    }
  };
  return { continuations, goBack, go, onMove };
}
