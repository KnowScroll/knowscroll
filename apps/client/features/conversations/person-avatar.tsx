import { StyleSheet, View } from 'react-native';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { personColourOf, universe, youColour } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';

/** The first letter of a name, as a person reads it (a whole code point, not half a character). */
export function initialOf(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').toUpperCase();
}

/** A face this large and larger has a letter of its own size. */
const LARGE = 46;
const LETTER = 0.42;

/**
 * A person's face: a circle in the colour they keep everywhere (D-502), with their initial in ink; yours is yellow.
 * Decoration only: the name is always written beside it, so it is hidden from screen readers.
 */
export function PersonAvatar({
  person,
  you = false,
  size = 44,
}: {
  readonly person: PublicPersonRef;
  readonly you?: boolean | undefined;
  readonly size?: number;
}) {
  const backgroundColor = you ? youColour.face : personColourOf(person.personId).face;
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor }]}
      testID="person-avatar"
    >
      <Text
        variant="ui"
        color={universe.ink}
        // The letter is part of the picture: in a large face it grows with the circle, not with the text size.
        style={size < LARGE ? null : { fontSize: size * LETTER, lineHeight: size * LETTER * 1.2 }}
      >
        {initialOf(person.displayName)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center' } });
