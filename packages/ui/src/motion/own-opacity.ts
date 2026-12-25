import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

/** The opacity a piece already has, so a move fades it to that and not to solid. */
export function ownOpacity(style: StyleProp<ViewStyle>): number {
  // `flatten` is typed apart for the app and for this package; what comes out is one plain style either way.
  const { opacity } = (StyleSheet.flatten(style as object) ?? {}) as ViewStyle;
  return typeof opacity === 'number' ? opacity : 1;
}
