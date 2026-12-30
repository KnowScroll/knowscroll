import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { ErrorState, IconButton, OfflineState, Skeleton, StateBlock } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { recorderFor } from '../scroll/reading-recorder';
import type { OpenedScroll } from '../scroll/scroll-session';
import { ScrollReaderSurface } from '../scroll/scroll-reader-surface';
import { useStatusIcons } from '../shell/status-icons';
import { useScrollSession } from '../scroll/use-scroll-session';
import type { MomentThread } from './share-stop-sheet';

/** One quiet screen for every state that is not the Scroll itself. */
function Frame({ children, onBack }: { readonly children: ReactNode; readonly onBack: () => void }) {
  const insets = useSafeAreaInsets();
  useStatusIcons('dark');
  return (
    <View role="main" style={[styles.ground, { paddingTop: insets.top + spacing[3] }]}>
      <IconButton icon="back" label="Back to thread" onPress={onBack} />
      <View style={styles.state}>{children}</View>
    </View>
  );
}

/**
 * Opens a Scroll (exposure, document, activation) and hands it to `children` once it is ready. Every
 * other state has its screen: opening, unavailable, needs an update, offline, error. This is where
 * reading begins: nothing is opened before the person chose to read.
 */
export function OpenScroll({
  scope,
  assetId,
  onBack,
  children,
}: {
  readonly scope: AccountScope;
  readonly assetId: string;
  readonly onBack: () => void;
  readonly children: (scroll: OpenedScroll) => ReactNode;
}) {
  const { session, state } = useScrollSession(scope, assetId);
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);
  switch (state.status) {
    case 'ready':
      return <>{children(state.scroll)}</>;
    case 'opening':
    case 'loading':
    case 'activating':
      return (
        <Frame onBack={onBack}>
          <Skeleton rows={3} label="Opening the Scroll" />
        </Frame>
      );
    case 'unavailable':
      return (
        <Frame onBack={onBack}>
          <StateBlock title="This Scroll isn’t available" body="It may have been removed, or it isn’t yours to open." />
        </Frame>
      );
    case 'needs_update':
      return (
        <Frame onBack={onBack}>
          <StateBlock title="This needs an app update" body="This version of KnowScroll can’t show this Scroll yet." />
        </Frame>
      );
    case 'offline':
      return (
        <Frame onBack={onBack}>
          <OfflineState body="This Scroll opens once you’re back online." onRetry={() => session.start()} />
        </Frame>
      );
    case 'error':
      return (
        <Frame onBack={onBack}>
          <ErrorState
            title="Couldn’t open this Scroll"
            body="Something went wrong on our side. Try again in a moment."
            onRetry={() => session.start()}
          />
        </Frame>
      );
  }
}

/**
 * A Scroll opened from a thread: the reader `/scroll/<id>` draws, with the same recorder, so what is read
 * here is an ordinary encounter of the original Scroll. The thread supplies the way back and `endSlot`, its foot (the
 * finish of a part). Parts and related Scrolls are not offered: the next part is chosen in the thread, whose player is
 * the only thing that tells a place (D-153).
 */
export function ThreadScroll({
  scope,
  scroll,
  onBack,
  endSlot,
  thread,
  initialStopId,
}: {
  readonly scope: AccountScope;
  readonly scroll: OpenedScroll;
  readonly onBack: () => void;
  readonly endSlot?: ReactNode;
  /** The thread this is read in: "Share a moment" sends into it. */
  readonly thread?: MomentThread | undefined;
  /** A shared moment opens at its paragraph. */
  readonly initialStopId?: string | undefined;
}) {
  const router = useRouter();
  useDocumentTitle(scroll.document.title);
  const [recorder] = useState(() => recorderFor(scope, scroll));
  // A Scroll that another screen covers is not being read: its time stops until it is back.
  const focused = useIsFocused();
  useLayoutEffect(() => {
    recorder.start();
    return () => recorder.end();
  }, [recorder]);
  return (
    <ScrollReaderSurface
      scroll={scroll}
      observer={recorder.observer}
      paused={!focused}
      initialStopId={initialStopId}
      momentThread={thread}
      moves={{ universe: () => router.navigate('/universe'), done: onBack, backLabel: 'Back to thread' }}
      endSlot={endSlot}
    />
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: content.paper, paddingHorizontal: layout.gutter },
  state: { paddingTop: spacing[9], alignItems: 'center' },
});
