import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type HostInstance } from 'react-native';
import { opacity, radius, spacing, target, universe } from '@knowscroll/design-tokens';
import { spaceActivates, Spinner, Text, useFocusRing, useTypeStyle } from '@knowscroll/ui';
import { takeLostFocus, useTakesLostFocus } from './panel-focus';
import { usePanelLook, type PanelLook } from './panel-look';

export type PanelButtonKind = 'main' | 'plain' | 'danger' | 'save' | 'cancel';

function paintOf(kind: PanelButtonKind, look: PanelLook) {
  switch (kind) {
    case 'main':
      return { fill: look.chosen, ink: look.onChosen, edge: look.chosen };
    case 'plain':
      return { fill: 'transparent', ink: look.ink, edge: look.ink };
    case 'danger':
      return { fill: 'transparent', ink: look.danger, edge: 'transparent' };
    // On the bar, which is dark in both appearances.
    case 'save':
      return { fill: universe.focus, ink: universe.ink, edge: universe.focus };
    case 'cancel':
      return { fill: 'transparent', ink: universe.paper, edge: universe.paper };
  }
}

export function PanelButton({
  label,
  name = label,
  kind = 'plain',
  disabled = false,
  busy = false,
  focusTurn = 0,
  onPress,
}: {
  readonly label: string;
  /** The accessible name where the label alone is one of many: "Remove Asha". It holds the label. */
  readonly name?: string;
  readonly kind?: PanelButtonKind;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** A new number brings a lost focus to this button. */
  readonly focusTurn?: number;
  readonly onPress: (() => void) | undefined;
}) {
  const place = useRef<HostInstance>(null);
  useTakesLostFocus(place, focusTurn);
  const look = usePanelLook();
  const paint = paintOf(kind, look);
  const focus = useFocusRing(kind === 'save' || kind === 'cancel' ? 'onDark' : 'onLight');
  const inert = disabled || busy;
  // A browser takes the focus from a button that cannot be pressed for a moment. The one that was pressed gets it back.
  const pressed = useRef(false);
  useEffect(() => {
    if (inert || !pressed.current) return;
    pressed.current = false;
    takeLostFocus(place.current);
  }, [inert]);
  return (
    <Pressable
      ref={place}
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={name}
      aria-disabled={inert}
      aria-busy={busy}
      disabled={inert}
      onPress={() => {
        pressed.current = true;
        onPress?.();
      }}
      style={[
        styles.button,
        { backgroundColor: paint.fill, borderColor: paint.edge },
        kind === 'danger' ? styles.bare : null,
        disabled ? styles.disabled : null,
        focus.style,
      ]}
    >
      {busy ? <Spinner size={18} color={paint.ink} /> : null}
      <Text variant="rowTitle" color={paint.ink} align="center">
        {label}
      </Text>
    </Pressable>
  );
}

export type SwitchKind = 'own' | 'through_everybody' | 'always';

/** One switch of the grid. Its name says the part and the people, because the grid's heads are far away for a screen reader. */
export function PanelSwitch({
  name,
  on,
  kind,
  changed,
  onPress,
}: {
  readonly name: string;
  readonly on: boolean;
  /** `through_everybody`: on because everybody has it. `always`: the group Admin. Neither can be pressed. */
  readonly kind: SwitchKind;
  /** Not saved yet. */
  readonly changed: boolean;
  readonly onPress: () => void;
}) {
  const look = usePanelLook();
  const focus = useFocusRing('onLight');
  const fixed = kind !== 'own';
  return (
    <Pressable
      {...focus.props}
      {...spaceActivates(onPress, fixed)}
      accessibilityRole="switch"
      accessibilityLabel={name}
      accessibilityState={{ checked: on, disabled: fixed }}
      aria-checked={on}
      aria-disabled={fixed}
      disabled={fixed}
      onPress={onPress}
      style={[styles.switch, focus.style]}
    >
      <View
        style={[
          styles.track,
          { backgroundColor: kind === 'always' ? look.chosen : on ? universe.cobalt : look.switchOff },
          kind === 'through_everybody' ? styles.faint : null,
          changed ? styles.changed : null,
        ]}
      />
      <View
        style={[
          styles.knob,
          { backgroundColor: kind === 'always' ? look.fixedKnob : look.knob },
          on ? styles.knobOn : null,
        ]}
      />
    </Pressable>
  );
}

/** One line to write with its button. Enter does what the button does. */
export function LineForm({
  name,
  placeholder,
  value,
  onChange,
  submit,
  submitName = submit,
  busy = false,
  maxLength,
  focused: startsFocused = false,
  onSubmit,
}: {
  readonly name: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly submit: string;
  readonly submitName?: string;
  readonly busy?: boolean;
  readonly maxLength?: number;
  readonly focused?: boolean;
  readonly onSubmit: () => void;
}) {
  return (
    <View style={styles.form}>
      <PanelInput
        name={name}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        onSubmit={onSubmit}
        maxLength={maxLength}
        focused={startsFocused}
      />
      <PanelButton kind="main" label={submit} name={submitName} busy={busy} onPress={onSubmit} />
    </View>
  );
}

export function PanelInput({
  name,
  placeholder,
  value,
  onChange,
  onSubmit,
  maxLength,
  focused: startsFocused = false,
}: {
  readonly name: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly onSubmit?: () => void;
  readonly maxLength?: number | undefined;
  readonly focused?: boolean;
}) {
  const look = usePanelLook();
  const type = useTypeStyle('rowTitle');
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      accessibilityLabel={name}
      placeholder={placeholder}
      placeholderTextColor={look.quiet}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      submitBehavior="submit"
      maxLength={maxLength}
      autoFocus={startsFocused}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect={false}
      spellCheck={false}
      allowFontScaling={false}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        styles.input,
        { fontFamily: type.fontFamily, fontSize: type.fontSize },
        { color: look.ink, backgroundColor: look.card, borderColor: focused ? look.ink : look.edge },
      ]}
    />
  );
}

/** A list or a page that could not be read, with the way to ask again. */
export function NotRead({ words, onRetry }: { readonly words: string; readonly onRetry: () => void }) {
  const look = usePanelLook();
  return (
    <View style={styles.notRead}>
      <Text variant="notice" color={look.danger}>
        {words}
      </Text>
      <PanelButton label="Try again" onPress={onRetry} />
    </View>
  );
}

export function PanelNote({ children }: { readonly children: string }) {
  return (
    <Text variant="notice" color={usePanelLook().quiet} style={styles.note}>
      {children}
    </Text>
  );
}

const TRACK = { width: 52, height: 30, knob: 24 } as const;

const styles = StyleSheet.create({
  button: {
    minHeight: target.minimum,
    paddingHorizontal: 18,
    paddingVertical: spacing[1],
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[2],
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer' as const,
  },
  /** Without an edge, so its words stand nearer to the end of the row. */
  bare: { paddingHorizontal: spacing[3] },
  disabled: { opacity: opacity.disabled },
  switch: { width: TRACK.width, height: target.minimum, justifyContent: 'center', borderRadius: radius.pill },
  track: { height: TRACK.height, borderRadius: radius.pill },
  /** As pale as the mock draws a switch that is on for everybody. */
  faint: { opacity: 1 / 3 },
  changed: { boxShadow: `0px 0px 0px 3px ${universe.focus}` },
  knob: {
    position: 'absolute',
    left: 3,
    width: TRACK.knob,
    height: TRACK.knob,
    borderRadius: radius.pill,
    boxShadow: '0px 1px 3px 0px rgba(21,48,42,0.35)',
  },
  knobOn: { left: TRACK.width - TRACK.knob - 3 },
  form: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: target.minimum,
    paddingHorizontal: spacing['3.5'],
    borderRadius: radius.card,
    borderWidth: 1,
  },
  notRead: { gap: spacing[3], alignItems: 'flex-start', paddingVertical: spacing[3] },
  note: { marginVertical: spacing['3.5'], marginHorizontal: spacing[1], maxWidth: 660 },
});
