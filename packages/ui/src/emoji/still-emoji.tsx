import { StyleSheet, Text } from 'react-native';

/** An emoji as the device draws it, in a square as big as a moving one. */
export function StillEmoji({
  text,
  size,
  hidden,
}: {
  readonly text: string;
  readonly size: number;
  /**
   * Given when a moving picture has the same place: whether that one is there yet. It stays for a screen reader and for copying,
   * and takes no part in how its box stands on the line.
   */
  readonly hidden?: boolean;
}) {
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      style={[
        styles.sign,
        { width: size, height: size, fontSize: Math.round(size * 0.8), lineHeight: size },
        hidden === undefined ? null : styles.under,
        hidden === true ? styles.hidden : null,
      ]}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  sign: { textAlign: 'center' },
  under: { position: 'absolute', left: 0, top: 0 },
  hidden: { opacity: 0 },
});
