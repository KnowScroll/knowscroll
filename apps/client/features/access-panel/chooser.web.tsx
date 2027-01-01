import { StyleSheet, View } from 'react-native';
import { radius, spacing, target } from '@knowscroll/design-tokens';
import { Icon, useFocusRing, useTypeStyle } from '@knowscroll/ui';
import type { ChooserProps } from './chooser';
import { usePanelLook } from './panel-look';

/** The browser's own list: it brings its keys, its names and, on a phone, the phone's own picker. */
export function Chooser<Value extends string>({ name, value, options, onChange }: ChooserProps<Value>) {
  const look = usePanelLook();
  const type = useTypeStyle('rowTitle');
  // Installs the app's focus ring, which this element asks for by its attribute.
  useFocusRing('onLight');
  return (
    <View style={styles.frame}>
      <select
        aria-label={name}
        data-ks-focus="onLight"
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next !== undefined) onChange(next.value);
        }}
        style={{
          appearance: 'none',
          width: '100%',
          minHeight: target.minimum,
          padding: `${String(spacing[1])}px ${String(spacing[7])}px ${String(spacing[1])}px ${String(spacing[3])}px`,
          borderRadius: radius.card,
          border: `1px solid ${look.edge}`,
          backgroundColor: look.card,
          color: look.ink,
          fontFamily: type.fontFamily,
          fontSize: type.fontSize,
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <View style={styles.arrow} pointerEvents="none" aria-hidden>
        <Icon name="chevronDown" size={16} color={look.ink} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { minWidth: 150, justifyContent: 'center' },
  arrow: { position: 'absolute', right: spacing['2.5'] },
});
