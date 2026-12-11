import { Platform, StyleSheet, View, type PressableProps } from 'react-native';
import { target } from '@knowscroll/design-tokens';

/** How far a control drawn at the 44 px minimum reaches past each edge to be a 48 px target (#932). */
export const PRESS_REACH = (target.comfortable - target.minimum) / 2;

/** Hit slop for a control as tall as the minimum; `wide` also reaches left and right (a dot as wide as it is tall). */
export function raisedHitSlop(wide = false): PressableProps['hitSlop'] {
  return Platform.OS === 'web'
    ? undefined
    : { top: PRESS_REACH, bottom: PRESS_REACH, ...(wide ? { left: PRESS_REACH, right: PRESS_REACH } : {}) };
}

/**
 * The part of a press that react-native-web has no hit slop for. A phone takes {@link raisedHitSlop}; on the web this
 * is an unseen box inside the control, reaching past its drawn edge, so a press just outside the drawing is the
 * control's own. Put it last among the control's children. It draws nothing and takes no room, so the control looks and
 * lays out as it did. `edge` is the control's border width: the box is measured from inside the border.
 */
export function PressReach({ wide = false, edge = 0 }: { readonly wide?: boolean; readonly edge?: number }) {
  if (Platform.OS !== 'web') return null;
  const across = (wide ? PRESS_REACH : 0) + edge;
  return (
    <View
      aria-hidden
      testID="press-reach"
      style={[styles.reach, { top: -PRESS_REACH - edge, bottom: -PRESS_REACH - edge, left: -across, right: -across }]}
    />
  );
}

const styles = StyleSheet.create({ reach: { position: 'absolute' } });
