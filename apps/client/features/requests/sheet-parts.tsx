import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { borderWidth, content, dimension, layout, opacity, radius, spacing } from '@knowscroll/design-tokens';
import { Button, IconButton, RequestStatusChip, Text } from '@knowscroll/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Where a bottom sheet of the encounter stands: held to the bottom edge, its paper scrolling inside. */
export const sheetFrame = StyleSheet.create({
  host: { flex: 1, justifyContent: 'flex-end' },
  viewport: {
    flexGrow: 0,
    maxHeight: '94%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: content.paper,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
});

export function GrabHandle() {
  return (
    <View style={styles.grab} aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
  );
}

/** The sheet of a request: it stays above the keyboard, with its title and Close over its content. */
export function RequestSheet({
  title,
  closeLabel,
  onClose,
  headingWraps = false,
  children,
}: {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  /** A long title may put Close on a line of its own. */
  readonly headingWraps?: boolean;
  readonly children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={sheetFrame.host}
      pointerEvents="box-none"
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={sheetFrame.viewport}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.sheet, { paddingBottom: spacing[7] + insets.bottom }]}
      >
        <GrabHandle />
        <View style={headingWraps ? styles.wrappingHeading : styles.heading}>
          <Text variant="displayL" heading={2}>
            {title}
          </Text>
          <IconButton icon="close" label={closeLabel} onPress={onClose} />
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** What a request that was closed without an answer says. */
export function ClosedRequest({
  again,
  message,
  testID,
}: {
  /** The work failed, not the idea, so the same ask can go again. */
  readonly again: boolean;
  readonly message: string;
  readonly testID?: string;
}) {
  return (
    <View role="status" style={styles.closed} testID={testID}>
      <RequestStatusChip status={again ? 'failed' : 'unavailable'} />
      {again ? (
        <Text variant="displayL" heading={3}>
          We couldn&apos;t prepare this one
        </Text>
      ) : null}
      <Text variant="body">{message}</Text>
    </View>
  );
}

/** The way to send the same ask again, or why it cannot be. */
export function TryAgain({ error, onPress }: { readonly error: string | undefined; readonly onPress: () => void }) {
  return (
    <>
      {error === 'too_many_open' ? (
        <View role="alert">
          <Text variant="bodyS">
            You have several requests still preparing. Let one finish, or cancel one in Your requests, then try again.
          </Text>
        </View>
      ) : null}
      {error === 'not_retryable' ? (
        <View role="alert">
          <Text variant="bodyS">This one can&apos;t be tried again. Asking another way may work.</Text>
        </View>
      ) : (
        <Button label="Try again" variant="primary" onPress={onPress} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grab: {
    alignSelf: 'center',
    width: dimension.grabHandle.width,
    height: dimension.grabHandle.height,
    borderRadius: dimension.grabHandle.radius,
    backgroundColor: content.ink,
    opacity: opacity.grabHandle,
  },
  sheet: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingTop: spacing[3],
    paddingHorizontal: layout.gutter,
    gap: spacing[3],
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
  },
  wrappingHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
  },
  closed: { gap: spacing[2], alignItems: 'flex-start' },
});
