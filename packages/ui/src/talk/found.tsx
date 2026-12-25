import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text as NativeText, View } from 'react-native';
import { borderWidth, radius, spacing, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { linkPress } from '../display/link';
import { currentPageSemantics, linkSemantics } from '../display/semantics';
import { EmojiWords } from '../emoji';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { PressScale } from '../motion';
import { Text, useTypeStyle, type TextProps } from '../text/text';
import { useTalkTheme } from './talk-theme';

/** A piece of a text: one of the words somebody searched for, or what stands between them. */
export interface FoundPiece {
  readonly text: string;
  readonly found: boolean;
}

/** A text with the words somebody searched for marked yellow. It is read out as one text. */
export function FoundText({
  pieces,
  ...text
}: Omit<TextProps, 'children'> & { readonly pieces: readonly FoundPiece[] }) {
  const { fontFamily } = useTypeStyle('uiS');
  return (
    <Text {...text}>
      {pieces.map((piece, n) =>
        piece.found ? (
          <NativeText key={n} allowFontScaling={false} style={[styles.mark, { fontFamily }]} testID="found-words">
            <EmojiWords variant="uiS">{piece.text}</EmojiWords>
          </NativeText>
        ) : (
          <EmojiWords key={n} variant={text.variant}>
            {piece.text}
          </EmojiWords>
        ),
      )}
    </Text>
  );
}

/** What a search found, of one kind, under its heading and how many there are. Every row has a line under it. */
export function FoundGroup({
  label,
  count,
  level = 2,
  rows,
}: {
  readonly label: string;
  /** "4", or "30+" while there may be more. */
  readonly count: string;
  readonly level?: 2 | 3;
  readonly rows: readonly { readonly key: string; readonly row: ReactNode }[];
}) {
  const theme = useTalkTheme();
  if (rows.length === 0) return null;
  return (
    <View>
      <View style={styles.heading}>
        <Text variant="monoXs" heading={level} color={theme.textFaint} style={styles.grows}>
          {label}
        </Text>
        <Text variant="monoXs" color={theme.textFaint}>
          {count}
        </Text>
      </View>
      <View role="list" accessibilityLabel={label}>
        {rows.map(({ key, row }) => (
          <View key={key} role="listitem">
            {row}
            <View aria-hidden style={[styles.line, { backgroundColor: theme.line }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

export interface FoundRowProps {
  /** Who wrote it, where, when and its words: everything that is drawn. */
  readonly label: string;
  readonly href: string;
  readonly onPress: () => void;
  readonly leading: ReactNode;
  /** "You" or the writer's name. */
  readonly who: string;
  /** "in Moon & tides". Nothing where the writer's name says it already. */
  readonly where?: string | undefined;
  readonly day: string;
  readonly pieces: readonly FoundPiece[];
  /** Its message is the one that is open beside the results. */
  readonly current?: boolean | undefined;
  readonly testID: string;
}

/** A message that a search found (D-511): who, where and which day, and about two lines of it. */
export function FoundRow({
  label,
  href,
  onPress,
  leading,
  who,
  where,
  day,
  pieces,
  current = false,
  testID,
}: FoundRowProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const [pressed, setPressed] = useState(false);
  return (
    <PressScale
      {...focus.props}
      {...linkSemantics(true)}
      {...linkPress({ href, onNavigate: onPress })}
      {...currentPageSemantics(current)}
      row
      accessibilityLabel={label}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID={testID}
      style={[styles.row, current || pressed ? { backgroundColor: theme.group.selected } : null, focus.style]}
    >
      {leading}
      <View style={styles.grows}>
        <View style={styles.top}>
          <Text variant="uiS" color={theme.text} numberOfLines={1} style={styles.who}>
            {who}
          </Text>
          <Text variant="meta" color={theme.textQuiet} numberOfLines={1} style={styles.where}>
            {where ?? ''}
          </Text>
          <Text variant="monoXs" color={theme.textFaint}>
            {day}
          </Text>
        </View>
        <FoundText variant="rowLine" color={theme.text} numberOfLines={2} pieces={pieces} />
      </View>
    </PressScale>
  );
}

/** A dark button over the foot of a chat that a search opened further back: "Back to latest". */
export function FootPill({
  icon,
  label,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[styles.latest, theme.name === 'sky' ? null : styles.raised, focus.style]}
    >
      <Icon name={icon} size={18} color={universe.paper} />
      <Text variant="uiS" color={universe.paper} style={styles.who}>
        {label}
      </Text>
    </PressScale>
  );
}

/** How far a row's tint goes past its words, on both sides. */
const TINT = spacing[3];

const styles = StyleSheet.create({
  /** The system's own text on the phone knows no padding inside a line. */
  mark: {
    color: universe.ink,
    backgroundColor: universe.focus,
    ...(Platform.OS === 'web' ? { borderRadius: 4, paddingHorizontal: 2 } : null),
  },
  heading: { flexDirection: 'row', gap: spacing[3], paddingTop: spacing[5], paddingBottom: spacing[1] },
  grows: { flex: 1, minWidth: 0 },
  line: { height: borderWidth.hairline },
  row: {
    flexDirection: 'row',
    gap: spacing[3],
    marginHorizontal: -TINT,
    paddingHorizontal: TINT,
    paddingVertical: 11,
    borderRadius: radius.lg,
  },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: spacing['0.5'] },
  who: { flexShrink: 1 },
  /** It takes the room that is left, so the day is always at the end. */
  where: { flex: 1, minWidth: 0 },
  latest: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: 18,
    paddingVertical: spacing[1],
    borderRadius: 22,
    backgroundColor: universe.ink,
  },
  raised: { boxShadow: '0px 4px 0px 0px rgba(21,48,42,0.3)' },
});
