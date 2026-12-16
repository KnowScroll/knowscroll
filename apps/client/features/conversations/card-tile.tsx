import { StyleSheet } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon, PressScale, Text, useDisplay, useFocusRing, type IconName } from '@knowscroll/ui';

/** A tile is this wide at least, so its words fit; with larger text fewer stand in a row. */
const TILE = 78;

/** One of the few things a card can do, as a picture over a word or two. */
export function CardTile({
  icon,
  words,
  label,
  main = false,
  onPress,
}: {
  readonly icon: IconName;
  readonly words: string;
  /** Its name, where the words on it are short for more. */
  readonly label: string;
  readonly main?: boolean;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  const { textScale } = useDisplay();
  const ink = main ? universe.paper : universe.ink;
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.tile, { minWidth: TILE * textScale }, main ? styles.main : null, focus.style]}
    >
      <Icon name={icon} size={22} color={ink} />
      <Text variant="metaS" color={ink} align="center">
        {words}
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minHeight: 70,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing[2],
    borderRadius: radius.edgeTab,
    backgroundColor: universe.paper2,
  },
  main: { backgroundColor: universe.cobalt, boxShadow: '0px 3px 0px 0px #1B2FB8' },
});
