import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { borderWidth, radius, spacing, talkMotion, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { linkPress } from '../display/link';
import { currentPageSemantics, linkSemantics } from '../display/semantics';
import { EmojiWords } from '../emoji';
import { Icon } from '../icons/icon';
import { FadeIn, PopIn, PressScale, Step } from '../motion';
import { Text } from '../text/text';
import { FoundText, type FoundPiece } from './found';
import { passed } from './row-order';
import { useTalkTheme } from './talk-theme';

export interface TalkRowProps {
  /** Its whole accessible name: everything that is drawn, what each mark stands for, and what there was no room for. */
  readonly label: string;
  readonly href: string;
  readonly onPress: () => void;
  /** A face, a thread's worlds or a room's emblem. */
  readonly leading: ReactNode;
  readonly name: string;
  /** The name in pieces, with the words in it that somebody searches for. */
  readonly found?: readonly FoundPiece[] | undefined;
  /** A word beside the name: "Private", "Invited". */
  readonly tag?: string | undefined;
  /** The last words, or the room's own line. */
  readonly line: string;
  readonly time?: string | undefined;
  /** Something is waiting: the last words are in full ink, with a dot where nothing is counted. */
  readonly unread?: boolean | undefined;
  /** How many new messages, where they are counted. */
  readonly count?: string | undefined;
  /** Mentions of the reader: "@ 3". */
  readonly mentions?: string | undefined;
  readonly muted?: boolean | undefined;
  /** It is the one open beside the list. */
  readonly current?: boolean | undefined;
  readonly testID: string;
}

/**
 * One chat in Talk's list (D-506): a friend, a thread or a room, all drawn the same way. A mark that comes while the
 * list is on the screen pops in, and new last words fade in.
 */
export function TalkRow({
  label,
  href,
  onPress,
  leading,
  name,
  found,
  tag,
  line,
  time,
  unread = false,
  count,
  mentions,
  muted = false,
  current = false,
  testID,
}: TalkRowProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const [pressed, setPressed] = useState(false);
  const [firstLine] = useState(line);
  const waits = unread || count !== undefined || mentions !== undefined;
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
      <View style={muted ? styles.muted : null} testID={`${testID}-face`}>
        {leading}
      </View>
      <View style={styles.words} testID={`${testID}-words`}>
        <View style={styles.title}>
          <FoundText
            variant="rowTitle"
            color={muted && !waits ? theme.textQuiet : theme.text}
            numberOfLines={1}
            style={styles.name}
            pieces={found ?? [{ text: name, found: false }]}
          />
          {tag === undefined ? null : (
            <View style={[styles.tag, { borderColor: theme.text }]}>
              <Text variant="monoXs" color={theme.text}>
                {tag}
              </Text>
            </View>
          )}
        </View>
        <FadeIn key={line} arrives={line !== firstLine}>
          <Text variant="rowLine" color={waits ? theme.text : theme.textQuiet} numberOfLines={1}>
            <EmojiWords variant="rowLine">{line}</EmojiWords>
          </Text>
        </FadeIn>
      </View>
      <View style={styles.end}>
        {time === undefined ? null : (
          <Text variant="label" color={theme.textFaint} style={styles.time}>
            {time}
          </Text>
        )}
        <View style={styles.marks}>
          <Badge words={mentions} fill={universe.focus} testID={`${testID}-mentions`} />
          <Badge words={count} fill={universe.orange} testID={`${testID}-count`} />
          {muted ? (
            <View testID={`${testID}-muted`}>
              <Icon name="bellOff" size={18} color={theme.textQuiet} />
            </View>
          ) : null}
          <PopIn show={unread && count === undefined} arrives={false}>
            <View style={styles.dot} testID={`${testID}-dot`} />
          </PopIn>
        </View>
      </View>
    </PressScale>
  );
}

/** Words on a colour at the end of a row. While it leaves it keeps the last it had. */
function Badge({ words, fill, testID }: { words: string | undefined; fill: string; testID: string }) {
  const [last, setLast] = useState(words);
  if (words !== undefined && words !== last) setLast(words);
  return (
    <PopIn show={words !== undefined} arrives={false}>
      <View style={[styles.badge, { backgroundColor: fill }]} testID={testID}>
        <Text variant="metaS" color={universe.ink}>
          {words ?? last}
        </Text>
      </View>
    </PopIn>
  );
}

/** The heading of a group of Talk's list: one level below "Talk", which is the page's own heading or a column's. */
export function TalkGroupLabel({ label, level = 2 }: { readonly label: string; readonly level?: 2 | 3 }) {
  return (
    <Text variant="monoXs" heading={level} color={useTalkTheme().textFaint} style={styles.label}>
      {label}
    </Text>
  );
}

/** What the rows of a group stand on: nothing on the sky, one white card in Daylight. */
export function TalkGroupCard({ children }: { readonly children: ReactNode }) {
  const { group } = useTalkTheme();
  return (
    <View
      style={[
        styles.group,
        {
          backgroundColor: group.fill,
          boxShadow: group.shadow,
          paddingHorizontal: group.inset,
          marginHorizontal: -group.out,
        },
      ]}
      testID="talk-group"
    >
      {children}
    </View>
  );
}

/** The key of the row that has just passed others on its way up, until it is in its place. */
function useRising(keys: readonly string[]): string | undefined {
  const [seen, setSeen] = useState(keys);
  const [rising, setRising] = useState<string>();
  if (keys.join() !== seen.join()) {
    setSeen(keys);
    setRising(passed(seen, keys));
  }
  useEffect(() => {
    if (rising === undefined) return;
    const settled = setTimeout(() => setRising(undefined), talkMotion.slide.duration);
    return () => clearTimeout(settled);
  }, [rising, seen]);
  return rising;
}

/**
 * Chats of one kind under their heading. When one gets new words it moves up past the others to its new place, over
 * them, and they step down. Nothing at all is drawn for a group with no rows.
 */
export function TalkGroup({
  label,
  level,
  rows,
}: {
  readonly label: string;
  readonly level?: 2 | 3;
  readonly rows: readonly { readonly key: string; readonly row: ReactNode }[];
}) {
  const { group, line } = useTalkTheme();
  const rising = useRising(rows.map(({ key }) => key));
  if (rows.length === 0) return null;
  return (
    <View>
      <TalkGroupLabel label={label} level={level} />
      <TalkGroupCard>
        <View role="list" accessibilityLabel={label}>
          {rows.map(({ key, row }, index) => (
            <Step key={key} style={key === rising ? [styles.over, { backgroundColor: group.lifted }] : null}>
              <View role="listitem">{row}</View>
              {index === rows.length - 1 ? null : (
                <View aria-hidden style={[styles.line, { backgroundColor: line }]} testID="talk-row-line" />
              )}
            </Step>
          ))}
        </View>
      </TalkGroupCard>
    </View>
  );
}

/** How far a row's tint goes past its words, on both sides. */
const TINT = spacing[3];

const styles = StyleSheet.create({
  label: { paddingTop: spacing[5], paddingBottom: spacing[1] },
  group: { borderRadius: radius.panel },
  over: { zIndex: 1, marginHorizontal: -TINT, paddingHorizontal: TINT, borderRadius: radius.lg },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3.5'],
    marginHorizontal: -TINT,
    paddingHorizontal: TINT,
    paddingVertical: 11,
    borderRadius: radius.lg,
  },
  line: { height: borderWidth.hairline },
  muted: { opacity: 0.72 },
  words: { flex: 1, minWidth: 0, gap: spacing['0.5'] },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  name: { flexShrink: 1 },
  tag: {
    flexShrink: 0,
    minHeight: 22,
    justifyContent: 'center',
    paddingHorizontal: spacing[2],
    borderRadius: radius.pill,
    borderWidth: 1.3,
  },
  end: { flexShrink: 0, alignItems: 'flex-end', gap: spacing['1.5'] },
  time: { textTransform: 'none' },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing['1.5'] },
  badge: {
    minWidth: 22,
    minHeight: 22,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: universe.orange },
});
