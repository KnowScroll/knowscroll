import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

/** The opacity a piece already has, so a move fades it to that and not to solid. */
export function ownOpacity(style: StyleProp<ViewStyle>): number {
  const opacity = StyleSheet.flatten(style)?.opacity;
  return typeof opacity === 'number' ? opacity : 1;
}
