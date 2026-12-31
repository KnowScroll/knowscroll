import { lazy, Suspense, useCallback, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FeatureName } from '@knowscroll/contracts';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { ErrorState } from '@knowscroll/ui';
import { screenLoadLayout } from '../../platform/screen-load-boundary';
import { useAccountAccess } from '../../providers/account-access';
import { FEATURE_PARTS, featureOfScreen, screenAddress } from './feature-parts';
import { loadClosedScreen } from './load-closed-screen';

const ClosedScreen = lazy(loadClosedScreen);

interface ScreenProps {
  readonly children: ReactElement;
  readonly route: { readonly name: string; readonly params?: object | undefined };
}

/**
 * A navigator's `screenLayout`: each screen has its own load boundary, and a screen that belongs to a feature is there only for a
 * person who has it. `base` is the navigator's own address, `inTabs` whether the tab navigator draws the bar around it.
 */
export function gatedScreens(base: string, inTabs: boolean) {
  return function GatedScreen({ children, route }: ScreenProps) {
    const feature = featureOfScreen(screenAddress(`${base}/${route.name}`));
    const named = Object.values(route.params ?? {}).find((value) => typeof value === 'string');
    return screenLoadLayout({
      children:
        feature === undefined ? (
          children
        ) : (
          <FeatureScreen feature={feature} inTabs={inTabs} named={named}>
            {children}
          </FeatureScreen>
        ),
    });
  };
}

function FeatureScreen({
  feature,
  inTabs,
  named,
  children,
}: {
  readonly feature: FeatureName;
  readonly inTabs: boolean;
  readonly named: string | undefined;
  readonly children: ReactElement;
}) {
  const access = useAccountAccess();
  const sight = access.status === 'known' ? access.features[feature] : access.status;
  /** The "coming" page: over nothing, or fading over the real screen once its light is in. */
  const [page, setPage] = useState<'none' | 'whole' | 'fading'>('none');
  const [wasOpen, setWasOpen] = useState(false);
  if (sight === 'coming' && page !== 'whole') setPage('whole');
  if (sight === 'hidden' && page !== 'none') setPage('none');
  const open = sight === 'on' && page !== 'whole';
  if (open && !wasOpen) setWasOpen(true);
  const onIn = useCallback(() => setPage('fading'), []);
  const onGone = useCallback(() => setPage('none'), []);
  const ground = <View style={[styles.ground, { backgroundColor: FEATURE_PARTS[feature].ground }]} />;
  if (access.status === 'unknown') return ground;
  if (access.status === 'failed') return <Unanswered askAgain={access.askAgain} />;
  return (
    <>
      {open ? children : null}
      {sight === 'on' && page === 'none' ? null : (
        <Suspense fallback={open ? null : ground}>
          <ClosedScreen
            feature={feature}
            sight={access.features[feature]}
            wasOpen={wasOpen}
            inTabs={inTabs}
            named={named}
            onIn={onIn}
            onGone={onGone}
          />
        </Suspense>
      )}
    </>
  );
}

/** The server never said on this device whether the person has this screen, so nothing says that they do or do not. */
function Unanswered({ askAgain }: { readonly askAgain: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View role="main" style={[styles.ground, styles.unanswered, { paddingTop: insets.top + spacing[24] }]}>
      <ErrorState title="Can't reach KnowScroll" body="This page needs an answer from the server." onRetry={askAgain} />
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1 },
  unanswered: { backgroundColor: content.paper, paddingHorizontal: layout.gutter, alignItems: 'center' },
});
