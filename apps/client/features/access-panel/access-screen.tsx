import { lazy, Suspense } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import { useAccountScope } from '../../providers/account-scope';
import { useAccountAccess } from '../../providers/account-access';
import { UnansweredScreen } from '../access/unanswered-screen';
import { NotFoundScreen } from '../not-found/not-found-screen';

/** The panel's code is a file of its own: only an admin's browser asks for it. */
const AccessPanel = lazy(() => import('./access-panel'));

function ForAdmins({ scope }: { readonly scope: AccountScope }) {
  const access = useAccountAccess();
  switch (access.status) {
    case 'unknown':
      return null;
    case 'failed':
      return <UnansweredScreen onRetry={access.askAgain} />;
    case 'known':
      return access.admin ? (
        <Suspense fallback={null}>
          <AccessPanel scope={scope} />
        </Suspense>
      ) : (
        <NotFoundScreen />
      );
  }
}

/** `/operator/access`. Whoever is not an admin, a signed-out visitor included, sees the page of an address that does not exist. */
export function AccessScreen() {
  const { state } = useAccountScope();
  if (state.status !== 'signed_in') return <NotFoundScreen />;
  return <ForAdmins scope={state.scope} />;
}
