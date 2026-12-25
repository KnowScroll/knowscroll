import { Component, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { ErrorState, OfflineState } from '@knowscroll/ui';

/**
 * A screen's code is downloaded when the screen is opened. Offline, or from a page older than the last deploy, the file does
 * not arrive: Expo's loader rejects with an `AsyncRequireError` (a script that loaded but did not register its modules is a
 * plain error that says so). Without this the whole page went blank. Every other error is thrown on, as before.
 */
const codeDidNotArrive = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AsyncRequireError' || error.message.startsWith('Chunk '));

/**
 * React remembers a failed `lazy` for as long as the page lives, so trying again means loading the page again: that also
 * picks up the new files after a deploy. It waits for the server to answer first, so trying with no connection stays on
 * this screen instead of leaving the app for the browser's own offline page.
 */
async function loadPageAgain(): Promise<void> {
  try {
    await fetch(window.location.href, { method: 'HEAD', cache: 'no-store' });
  } catch {
    return;
  }
  window.location.reload();
}

function ScreenDidNotArrive() {
  const retry = () => void loadPageAgain();
  return (
    <View role="main" style={styles.ground}>
      {navigator.onLine ? (
        <ErrorState title="Couldn't open that" body="Your place is kept." onRetry={retry} />
      ) : (
        <OfflineState body="Your place is kept. Try again when you're connected." onRetry={retry} />
      )}
    </View>
  );
}

class ScreenLoadBoundary extends Component<
  { readonly children: ReactNode },
  { readonly failure: { readonly error: unknown } | null }
> {
  override state: { readonly failure: { readonly error: unknown } | null } = { failure: null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } };
  }

  override render() {
    const { failure } = this.state;
    if (failure === null) return this.props.children;
    if (!codeDidNotArrive(failure.error)) throw failure.error;
    return <ScreenDidNotArrive />;
  }
}

/**
 * Every navigator's `screenLayout`: each screen has its own boundary, so a screen that does not arrive takes only its own
 * place. The navigator stays, with its address, its tab bar and Back.
 */
export const screenLoadLayout = ({ children }: { readonly children: ReactElement }) => (
  <ScreenLoadBoundary>{children}</ScreenLoadBoundary>
);

const styles = StyleSheet.create({
  ground: {
    flex: 1,
    backgroundColor: content.paper,
    paddingHorizontal: layout.gutter,
    paddingTop: spacing[24],
    alignItems: 'center',
  },
});
