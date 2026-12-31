import { lazy, Suspense } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { layout, spacing } from '@knowscroll/design-tokens';
import { Skeleton } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { useAccountAccess } from '../../providers/account-access';
import { UnansweredScreen } from '../access/unanswered-screen';
import { NotFoundScreen } from '../not-found/not-found-screen';
import { usePanelLook } from './panel-look';

/** The panel's code is a file of its own: only an admin's browser asks for it. */
const AccessPanel = lazy(() => import('./access-panel'));

/** The server's answer or the panel's code is on its way. It does not say what the page is: whoever is no admin sees this too. */
function Waiting() {
  const look = usePanelLook();
  const insets = useSafeAreaInsets();
  return (
    <View role="main" style={[styles.waiting, { backgroundColor: look.ground, paddingTop: insets.top + spacing[8] }]}>
      <Skeleton />
    </View>
  );
}

function ForAdmins({ scope }: { readonly scope: AccountScope }) {
  const access = useAccountAccess();
  switch (access.status) {
    case 'unknown':
      return <Waiting />;
    case 'failed':
      return <UnansweredScreen onRetry={access.askAgain} />;
    case 'known':
      return access.admin ? (
        <Suspense fallback={<Waiting />}>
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

const styles = StyleSheet.create({ waiting: { flex: 1, paddingHorizontal: layout.gutter } });
