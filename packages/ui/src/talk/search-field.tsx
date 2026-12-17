import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { stillComposing } from '../display/composing';
import { useFocusRing } from '../display/focus-ring';
import { Icon } from '../icons/icon';
import { PressScale } from '../motion';
import { Text, useTypeStyle } from '../text/text';
import { useTalkTheme } from './talk-theme';

export interface SearchFieldProps {
  /** What it searches. It stands in the field while nothing is typed, and it is the field's name. */
  readonly label: string;
  /** Fewer words for in the field, where there is no room for them all. */
  readonly placeholder?: string | undefined;
  /** The one chat that is searched: its face and name stand in the field, in place of the glass. */
  readonly where?: { readonly face: ReactNode; readonly name: string } | undefined;
  readonly value: string;
  readonly onChange: (typed: string) => void;
  /** Closes the search, with its own × and with Escape. Without it the × is there once something is typed, and clears it. */
  readonly onClose?: (() => void) | undefined;
  readonly maxLength?: number | undefined;
  /** The cursor starts in it. */
  readonly autoFocus?: boolean;
  /** The list it searches, when the arrow keys move in it while the cursor stays in the field. */
  readonly list?:
    | {
        readonly id: string;
        /** The id of the one the keys have reached. */
        readonly active: string | undefined;
        /** Says whether it used the key: then the field does nothing with it. */
        readonly onKey: (key: string) => boolean;
      }
    | undefined;
  readonly testID?: string | undefined;
}

/** Where somebody types what they look for in Talk (D-511). The browser is asked not to keep it either. */
export function SearchField({
  label,
  placeholder = label,
  where,
  value,
  onChange,
  onClose,
  maxLength,
  autoFocus = false,
  list,
  testID,
}: SearchFieldProps) {
  const theme = useTalkTheme();
  const type = useTypeStyle('bubble');
  const focus = useFocusRing('onLight');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const clear = () => {
    onChange('');
    input.current?.focus();
  };
  return (
    <View
      accessibilityRole="search"
      testID="search-box"
      style={[styles.field, { backgroundColor: theme.input.fill, borderColor: focused ? theme.focus : 'transparent' }]}
    >
      {where === undefined ? (
        <View aria-hidden>
          <Icon name="search" size={20} color={theme.input.placeholder} />
        </View>
      ) : (
        // The field's own name says it.
        <View aria-hidden style={styles.where} testID="search-where">
          {where.face}
          <Text variant="uiS" color={universe.ink} numberOfLines={1} style={styles.name}>
            {where.name}
          </Text>
        </View>
      )}
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.input.placeholder}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        enterKeyHint="search"
        allowFontScaling={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyPress={(event) => {
          if (stillComposing(event.nativeEvent)) return;
          if (list?.onKey(event.nativeEvent.key) === true) event.preventDefault();
          else if (event.nativeEvent.key === 'Escape') onClose?.();
        }}
        {...(list === undefined
          ? null
          : {
              role: 'combobox' as const,
              'aria-expanded': true,
              'aria-autocomplete': 'list' as const,
              'aria-controls': list.id,
              'aria-activedescendant': list.active,
            })}
        testID={testID}
        style={[
          styles.input,
          {
            fontFamily: type.fontFamily,
            fontSize: type.fontSize,
            lineHeight: type.lineHeight,
            color: theme.input.text,
          },
          noOutline,
        ]}
      />
      {onClose === undefined && value === '' ? null : (
        <PressScale
          {...focus.props}
          accessibilityRole="button"
          accessibilityLabel={onClose === undefined ? 'Clear' : 'Close search'}
          onPress={onClose ?? clear}
          testID="search-end"
          style={[styles.end, focus.style]}
        >
          <View style={styles.round}>
            <Icon name="close" size={18} strokeWidth={2.4} color={universe.ink} />
          </View>
        </PressScale>
      )}
    </View>
  );
}

/** The field's edge shows the focus, so the browser's own outline is not drawn inside it. */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = StyleSheet.create({
  field: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: spacing['3.5'],
    paddingRight: 1,
    borderWidth: 2,
    borderRadius: radius.pill,
  },
  where: {
    flexShrink: 1,
    maxWidth: '55%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 3,
    paddingLeft: 3,
    paddingRight: 10,
    marginLeft: -6,
    borderRadius: radius.pill,
    backgroundColor: universe.paper2,
  },
  name: { flexShrink: 1 },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, paddingHorizontal: 0 },
  end: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // Smaller than what can be pressed.
  round: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(21,48,42,0.12)',
  },
});
