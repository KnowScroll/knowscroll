import { createFriendsSession, type AccountScope, type FriendsSession } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';
import { useMountedResource } from '../../platform/use-mounted-resource';

/** A mounted view owns one ephemeral session, keyed by scope OBJECT rather than account text. */
export function useFriendsSession(scope: AccountScope): FriendsSession | undefined {
  return useMountedResource(scope, 'friends', (own) => {
    const session = createFriendsSession({ scope: own, newCommandId });
    return { value: session, dispose: () => session.dispose() };
  });
}
