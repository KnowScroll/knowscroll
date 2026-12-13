import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { NOTIFY_CHOICES } from '@knowscroll/client-core';
import type { RoomNotify } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Button, Text, useFocusRing } from '@knowscroll/ui';

function Choice({
  label,
  hint,
  selected,
  disabled,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly hint: string | undefined;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="radio"
      aria-checked={selected}
      accessibilityLabel={hint === undefined ? label : `${label}, ${hint}`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.choice, selected ? styles.choiceOn : null, focus.style]}
      testID={testID}
    >
      <View style={[styles.dot, selected ? styles.dotOn : null]} aria-hidden />
      <View style={styles.words}>
        <Text variant="ui">{label}</Text>
        {hint === undefined ? null : (
          <Text variant="metaS" color={content.ink2}>
            {hint}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/**
 * A room's Notifications sheet (V6_P08): three choices as a radio group, for this room only. A choice is saved as soon as it is made,
 * and the one already set is not sent again. When the server refuses, the old choice comes back. Done only closes the sheet. The
 * switch for being told about a new match is one setting for every room, so it is not a fourth choice: the room's menu passes it as
 * `footer`, and it stands under the three choices.
 */
export function NotifyChoices({
  roomName,
  notify,
  working = false,
  onChoose,
  onDone,
  footer,
}: {
  readonly roomName: string;
  /** What the room says is set now. */
  readonly notify: RoomNotify;
  /** Another command is on its way. */
  readonly working?: boolean;
  /** Saves a choice; resolves to whether the server took it. */
  readonly onChoose: (notify: RoomNotify) => Promise<boolean | undefined>;
  readonly onDone: () => void;
  /** What stands under the three choices and above Done: the setting that is for every room. */
  readonly footer?: ReactNode;
}) {
  const [chosen, setChosen] = useState(notify);
  const [said, setSaid] = useState(notify);
  // What the room says is the truth: a reading that changes it (another device) wins over what was last tapped.
  if (notify !== said) {
    setSaid(notify);
    setChosen(notify);
  }
  const choose = (next: RoomNotify) => {
    if (next === chosen) return;
    const before = chosen;
    setChosen(next);
    void onChoose(next).then((accepted) => {
      if (accepted === false) setChosen(before);
    });
  };
  return (
    <View style={styles.panel} testID="notify-sheet">
      <Text variant="bodyS" color={content.ink2}>{`For ${roomName} only.`}</Text>
      <View role="radiogroup" accessibilityLabel="Notifications" style={styles.choices}>
        {NOTIFY_CHOICES.map((choice) => (
          <Choice
            key={choice.notify}
            label={choice.label}
            hint={choice.hint}
            selected={choice.notify === chosen}
            disabled={working}
            onPress={() => choose(choice.notify)}
            testID={`notify-${choice.notify}`}
          />
        ))}
      </View>
      {footer}
      <Button label="Done" variant="primary" onPress={onDone} testID="notify-done" />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing[3] },
  choices: { gap: spacing[2] },
  choice: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    backgroundColor: content.paper,
  },
  choiceOn: { backgroundColor: content.highlight },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    backgroundColor: content.paper,
  },
  dotOn: { backgroundColor: content.accent },
  words: { flex: 1, gap: spacing['0.5'] },
});
