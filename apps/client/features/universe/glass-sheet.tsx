import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Text } from '@knowscroll/ui';

const GLASS = 'rgba(6,26,38,0.92)';
const GLASS_EDGE = 'rgba(255,255,255,0.15)';

/**
 * The glass sheet over the sky: a dialog with a kicker, a title where it has one and a Close button, then what it holds.
 *
 * `keyboard` is what the sheet does with the keyboard:
 * - `takes`: on the web it takes it when it opens, without becoming a Tab stop; Escape closes it and goes no further.
 * - `tab-stop`: the same, and the sheet is a Tab stop too (`focusable`).
 * - left out: neither.
 */
export function GlassSheet({
  testID,
  label,
  kicker,
  title,
  titleTestID,
  closeTestID,
  keyboard,
  onClose,
  children,
}: {
  readonly testID: string;
  /** The dialog's name. */
  readonly label: string;
  readonly kicker: string;
  readonly title?: string;
  readonly titleTestID?: string;
  readonly closeTestID?: string;
  readonly keyboard?: 'takes' | 'tab-stop';
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const sheet = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || keyboard === undefined) return;
    const element = sheet.current as unknown as HTMLElement | null;
    if (element) {
      // A tab stop keeps the place `focusable` gave it in the Tab order.
      if (keyboard === 'takes') element.tabIndex = -1;
      element.focus();
    }
  }, [keyboard]);
  const onKeyDown: NonNullable<ViewProps['onKeyDown']> = (event) => {
    if (!('key' in event.nativeEvent) || event.nativeEvent.key !== 'Escape') return;
    // The sheet takes the key: it must not also leave what is under it (a stop, the web).
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  const kickerText = (
    <Text variant="label" color={space.label2}>
      {kicker}
    </Text>
  );
  return (
    <View
      ref={sheet}
      testID={testID}
      role="dialog"
      accessibilityLabel={label}
      {...(keyboard === 'tab-stop' ? { focusable: true } : {})}
      {...(Platform.OS === 'web' && keyboard !== undefined ? { onKeyDown } : {})}
      style={styles.sheet}
    >
      <View style={styles.head}>
        {title === undefined ? (
          kickerText
        ) : (
          <View style={styles.headText}>
            {kickerText}
            <Text variant="title" heading={2} color="#ffffff" testID={titleTestID}>
              {title}
            </Text>
          </View>
        )}
        <IconButton icon="close" label="Close" variant="onSpace" onPress={onClose} testID={closeTestID} />
      </View>
      {children}
    </View>
  );
}

/** A sheet's one button, at the left under its words. */
export function SheetAction({ children }: { readonly children: ReactNode }) {
  return <View style={styles.action}>{children}</View>;
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: GLASS,
    borderColor: GLASS_EDGE,
    borderWidth: 1,
    borderRadius: 24,
    padding: spacing[4],
    gap: spacing[3],
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3] },
  headText: { flex: 1, minWidth: 0 },
  action: { alignItems: 'flex-start' },
});
