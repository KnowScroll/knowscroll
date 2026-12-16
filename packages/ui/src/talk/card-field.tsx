import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import { opacity, radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { Text, useTypeStyle } from '../text/text';

export interface CardFieldProps {
  /** Over the field, and its name. With an `icon` it stands in the field instead, until something is written. */
  readonly label: string;
  readonly icon?: IconName | undefined;
  readonly value: string;
  readonly onChange: (text: string) => void;
  /** What stands when nothing is written. */
  readonly placeholder?: string | undefined;
  readonly maxLength?: number;
  readonly multiline?: boolean;
  readonly disabled?: boolean;
  readonly testID?: string | undefined;
}

/** One line to write, or a few, on a paper card of Talk. Its edge is ink while it is written in or holds something. */
export function CardField({
  label,
  icon,
  value,
  onChange,
  placeholder,
  maxLength,
  multiline = false,
  disabled = false,
  testID,
}: CardFieldProps) {
  const type = useTypeStyle('bubble');
  const [focused, setFocused] = useState(false);
  const inUse = focused || value !== '';
  return (
    <View style={styles.field}>
      {icon === undefined ? (
        <View aria-hidden>
          <Text variant="label" color={universe.ink2}>
            {label}
          </Text>
        </View>
      ) : (
        <View style={styles.icon} aria-hidden pointerEvents="none">
          <Icon name={icon} size={20} color={universe.ink2} />
        </View>
      )}
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={icon === undefined ? placeholder : label}
        placeholderTextColor={universe.ink2}
        editable={!disabled}
        aria-disabled={disabled}
        maxLength={maxLength}
        multiline={multiline}
        allowFontScaling={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        testID={testID}
        style={[
          styles.input,
          { fontFamily: type.fontFamily, fontSize: type.fontSize, lineHeight: type.lineHeight },
          icon === undefined ? null : styles.afterIcon,
          inUse ? styles.inUse : null,
          focused ? styles.focused : null,
          disabled ? styles.disabled : null,
          noOutline,
        ]}
      />
    </View>
  );
}

/** The edge shows the focus, so the browser's own outline is not drawn over the round corners. */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: universe.paper2,
    color: universe.ink,
  },
  icon: { position: 'absolute', left: spacing[4], top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 },
  afterIcon: { paddingLeft: 46 },
  inUse: { borderColor: universe.ink, backgroundColor: universe.paper },
  /** Cobalt, 3:1 and more against paper: where the typing goes. */
  focused: { borderColor: universe.cobalt },
  disabled: { opacity: opacity.disabled },
});
