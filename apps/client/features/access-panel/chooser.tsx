import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, spacing, target } from '@knowscroll/design-tokens';
import { BottomSheet, Icon, Text } from '@knowscroll/ui';
import { RadioRow } from '../visibility/choice-rows';
import { usePanelLook } from './panel-look';

export interface ChooserProps<Value extends string> {
  /** What is chosen here: "What others see instead of Talk". */
  readonly name: string;
  readonly value: Value;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  readonly onChange: (value: Value) => void;
}

/** One of a few, where there is no room to show them all: a sheet on a phone app, the browser's own list on the web. */
export function Chooser<Value extends string>({ name, value, options, onChange }: ChooserProps<Value>) {
  const look = usePanelLook();
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value)?.label ?? value;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${chosen}`}
        onPress={() => setOpen(true)}
        style={[styles.box, { backgroundColor: look.card, borderColor: look.edge }]}
      >
        <Text variant="notice" color={look.ink}>
          {chosen}
        </Text>
        <Icon name="chevronDown" size={16} color={look.ink} />
      </Pressable>
      <BottomSheet visible={open} title={name} onClose={() => setOpen(false)}>
        <View role="radiogroup" aria-label={name} style={styles.options}>
          {options.map((option) => (
            <RadioRow
              key={option.value}
              label={option.label}
              checked={option.value === value}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: target.minimum,
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radius.card,
    borderWidth: 1,
  },
  options: { gap: spacing[2] },
});
