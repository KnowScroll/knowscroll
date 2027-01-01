import { StyleSheet } from 'react-native';
import { borderWidth, content, radius, space, spacing, target } from '@knowscroll/design-tokens';

/** The search field of the universe: the pill, its input and the bar they stand in. */
export const searchFieldStyles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  field: {
    flex: 1,
    minHeight: target.comfortable,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingLeft: spacing[4],
    paddingRight: spacing[1],
    borderRadius: radius.pill,
    backgroundColor: content.paper,
    borderWidth: borderWidth.regular,
    borderColor: space.focus,
  },
  input: { flex: 1, minHeight: target.comfortable, color: content.ink, fontSize: 16, outlineStyle: 'none' as never },
});
