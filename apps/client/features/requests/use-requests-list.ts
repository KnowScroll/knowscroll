import type { AccountScope } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';
import { useMountedResource } from '../../platform/use-mounted-resource';
import { createRequestsListSession, type RequestsListSession } from './requests-list-session';

/**
 * The requests list of the signed-in person for as long as the calling view is mounted: it reads on
 * mount and looks again quietly while something is preparing. Keyed by the scope object, so an
 * account or epoch change drops it. Mount `RequestsList` with the result.
 */
export function useRequestsList(scope: AccountScope): RequestsListSession | undefined {
  return useMountedResource(scope, 'requests', (own) => {
    const session = createRequestsListSession(own, newCommandId);
    session.visible(true);
    return { value: session, dispose: () => session.visible(false) };
  });
}
