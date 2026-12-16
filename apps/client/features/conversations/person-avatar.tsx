import { StyleSheet, View } from 'react-native';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { personColourOf, universe, youColour } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';

/** The first letter of a name, as a person reads it (a whole code point, not half a character). */
export function initialOf(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').toUpperCase();
}

/** A face this large and larger, or this small and smaller, has a letter of its own size. */
const LARGE = 46;
const SMALL = 24;
const LETTER = 0.42;

function Face({ letter, colour, size }: { readonly letter: string; readonly colour: string; readonly size: number }) {
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: colour }]}
      testID="person-avatar"
    >
      <Text
        variant="ui"
        color={universe.ink}
        // The letter is part of the picture: in a large face, and in the small ones on a world, it grows with the circle, not with the text size.
        style={size < LARGE && size > SMALL ? null : { fontSize: size * LETTER, lineHeight: size * LETTER * 1.2 }}
      >
        {letter}
      </Text>
    </View>
  );
}

/** The reader's own face, where no person of theirs is at hand: their account's initial. */
export function YourAvatar({ initial, size = 44 }: { readonly initial: string | undefined; readonly size?: number }) {
  return <Face letter={initial ?? ''} colour={youColour.face} size={size} />;
}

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
  return (
    <Face
      letter={initialOf(person.displayName)}
      colour={you ? youColour.face : personColourOf(person.personId).face}
      size={size}
    />
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center' } });
