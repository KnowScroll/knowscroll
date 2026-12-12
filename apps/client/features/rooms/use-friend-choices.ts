import { useEffect, useState } from 'react';
import { readFriendChoices, talkFailure, type AccountScope, type FriendChoices } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';

export type FriendChoicesState = { readonly status: 'loading' | 'ready' | 'failed' } & FriendChoices;

/** The person's friends to choose among, read once when the screen that shows them opens. Reading tells nobody anything. */
export function useFriendChoices(scope: AccountScope): FriendChoicesState {
  const [state, setState] = useState<FriendChoicesState>({ status: 'loading', items: [], recentCount: 0 });
  useEffect(() => {
    let current = true;
    readFriendChoices(scope, newCommandId).then(
      (choices) => {
        if (current) setState({ status: 'ready', ...choices });
      },
      (error: unknown) => {
        if (current && talkFailure(error) !== 'ended') setState({ status: 'failed', items: [], recentCount: 0 });
      },
    );
    return () => {
      current = false;
    };
  }, [scope]);
  return state;
}
