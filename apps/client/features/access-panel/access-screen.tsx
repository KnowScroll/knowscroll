import { lazy, Suspense } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import { useAccountScope } from '../../providers/account-scope';
import { useAdminAnswer } from '../../providers/account-access';
import { NotFoundScreen } from '../not-found/not-found-screen';
import { UnansweredScreen } from './unanswered-screen';

/** The panel's code is a file of its own: only an admin's browser asks for it. */
const AccessPanel = lazy(() => import('./access-panel'));

function ForAdmins({ scope }: { readonly scope: AccountScope }) {
  const { answer, askAgain } = useAdminAnswer(scope);
  switch (answer) {
    case 'unknown':
      return null;
    case 'unanswered':
      return <UnansweredScreen onRetry={askAgain} />;
    case 'not_admin':
      return <NotFoundScreen />;
    case 'admin':
      return (
        <Suspense fallback={null}>
          <AccessPanel scope={scope} />
        </Suspense>
      );
  }
}

/** `/operator/access`. Whoever is not an admin, a signed-out visitor included, sees the page of an address that does not exist. */
export function AccessScreen() {
  const { state } = useAccountScope();
  if (state.status !== 'signed_in') return <NotFoundScreen />;
  return <ForAdmins scope={state.scope} />;
}
