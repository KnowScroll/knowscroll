import { memo, useDeferredValue, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type Role } from 'react-native';
import type { ListedEmoji, SkinTone } from '@knowscroll/client-core/emoji-list';
import { borderWidth, spacing, universe } from '@knowscroll/design-tokens';
import { Emoji, SearchField, Spinner, TalkThemeProvider, Text, useFocusRing, useTalkTheme } from '@knowscroll/ui';
import { drawnPieces } from '../../providers/emoji';
import { CELL, cellAfter, isArrow, pickerRows, rowsInView, type PickerRow, type PickerSection } from './picker-rows';
import type { EmojiList } from './use-emoji-list';

/** What stands at the top for each group, in the list's order. */
const GROUP_SIGNS = ['🎉', '😀', '👋', '🐻', '🍔', '⚽', '🚗', '💡', '🔣', '🏁'];
const TONE_NAMES = ['yellow', 'light', 'medium light', 'medium', 'medium dark', 'dark'] as const;
const HAND: Pick<ListedEmoji, 'text' | 'tones'> = { text: '✋', tones: true };

export const PICKER_WIDTH = 340;
const HEIGHT = 436;
/** Beside a pointer: its whole height, or what a low window leaves. */
export const pickerHeight = (window: { readonly height: number }): number =>
  Math.min(HEIGHT, Math.max(260, window.height - 220));
const SIDE = 10;
const MOST_FOUND = 96;
/** An emoji takes about this much of the width of a phone. */
const PHONE_CELL = 44;

/** A press in the picker does not take the cursor out of the message box. */
const keepsCursor =
  Platform.OS === 'web' ? { onPointerDown: (event: { preventDefault: () => void }) => event.preventDefault() } : null;

export interface EmojiPickerProps {
  /** `undefined` while it loads. */
  readonly list: EmojiList | 'failed' | undefined;
  /** A phone: as wide as the place it stands in, and no search field takes the focus. */
  readonly sheet: boolean;
  /** How high it is. Without one: on a phone as high as its keyboard, elsewhere `pickerHeight`. */
  readonly height?: number | undefined;
  /** The ones used last on this device, the newest first, as they stand in a message. */
  readonly last: readonly string[];
  readonly tone: SkinTone;
  readonly onTone: (tone: SkinTone) => void;
  readonly onPick: (emoji: ListedEmoji) => void;
  readonly onClose: () => void;
  /** Said at the foot of a phone's picker while no emoji is named there. */
  readonly hint?: string | undefined;
  /** Said at the foot instead of anything else, and read out: why the one that was picked was not taken. */
  readonly note?: string | undefined;
}

/** All emoji (D-515): the groups at the top, a search, and at the foot the name of the one pointed at and the skin tone. */
export function EmojiPicker(props: EmojiPickerProps) {
  const { list, sheet, last, tone, onTone, onPick, onClose, hint = 'Pick as many as you like', note } = props;
  const theme = useTalkTheme();
  const id = useId();
  const window = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [typed, setTyped] = useState('');
  const query = useDeferredValue(typed.trim());
  const [scrolled, setScrolled] = useState(0);
  const [seen, setSeen] = useState(HEIGHT);
  const [active, setActive] = useState<number>();
  const [pointed, setPointed] = useState<ListedEmoji>();
  const [tones, setTones] = useState(false);
  const [lastNow] = useState(last);
  const columns = sheet ? Math.max(6, Math.floor((window.width - 2 * SIDE) / PHONE_CELL)) : 8;

  const all = typeof list === 'object' ? list : undefined;
  const { groups, tabs } = useMemo(() => {
    if (all === undefined) return { groups: [], tabs: [] };
    const used = all.listedOf(lastNow).slice(0, columns);
    const [party, ...others] = all.emojiGroups;
    const shown: (PickerSection<ListedEmoji> & { readonly sign?: string | undefined })[] = [
      ...(used.length === 0 ? [] : [{ name: 'Last used', emoji: used, sign: '🕘' }]),
      ...(party === undefined ? [] : [{ ...party, sign: GROUP_SIGNS[0] }]),
      { name: 'Moving', emoji: all.movingPicks },
      ...others.map((group, n) => ({ ...group, sign: GROUP_SIGNS[n + 1] })),
    ];
    return {
      groups: shown,
      tabs: shown.flatMap(({ name, sign }, at) => (sign === undefined ? [] : [{ name, sign, at }])),
    };
  }, [all, lastNow, columns]);
  const rows = useMemo(() => {
    const found = query === '' || all === undefined ? undefined : all.findEmoji(query, MOST_FOUND);
    return pickerRows(found === undefined ? groups : [{ name: '', emoji: found }], columns);
  }, [all, query, groups, columns]);
  const chosen = query === '' ? active : (active ?? 0);
  const inGroup = rows.starts.findLastIndex((start) => start < scrolled + CELL);
  const tabNow = query === '' ? tabs.findLast(({ at }) => at <= inGroup)?.at : undefined;
  const at = (place: number | undefined) => {
    const row = rows.rows.find(
      (one) =>
        one.kind === 'emoji' && place !== undefined && place >= one.first && place < one.first + one.emoji.length,
    );
    return row?.kind === 'emoji' && place !== undefined ? { row, emoji: row.emoji[place - row.first] } : undefined;
  };
  const reached = at(chosen);
  const named = pointed ?? (active === undefined && query === '' ? undefined : reached?.emoji);

  const goTo = (top: number, animated = false) => scroll.current?.scrollTo({ y: top, animated });
  /** The group somebody pressed while a search was open: it is gone to once all emoji are there again. */
  const next = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (next.current === undefined || query !== '') return;
    scroll.current?.scrollTo({ y: rows.starts[next.current] ?? 0, animated: false });
    next.current = undefined;
  }, [query, rows]);
  const onKey = (key: string, inGrid = false): boolean => {
    if (key === 'Escape') {
      onClose();
      return true;
    }
    if (key === 'Enter') {
      if (reached?.emoji !== undefined) onPick(reached.emoji);
      return true;
    }
    // Left and Right move the cursor in what is typed, until Up or Down has gone into the emoji.
    if (!isArrow(key) || (!inGrid && active === undefined && (key === 'ArrowLeft' || key === 'ArrowRight')))
      return false;
    const next = cellAfter(rows, active === undefined && query !== '' ? 0 : active, key);
    setActive(next);
    setPointed(undefined);
    const row = at(next)?.row;
    if (row !== undefined && row.top < scrolled) goTo(row.top);
    if (row !== undefined && row.top + row.height > scrolled + seen) goTo(row.top + row.height - seen);
    return true;
  };

  const rule = { borderColor: theme.menu.rule };
  return (
    <View
      role="dialog"
      accessibilityLabel="Emoji"
      testID="emoji-picker"
      {...{
        // Only a browser has keys here.
        onKeyDown: (event: unknown) => {
          if ((event as { key?: string }).key === 'Escape') onClose();
        },
      }}
      style={[
        styles.panel,
        sheet
          ? [styles.sheet, { height: props.height ?? Math.min(340, Math.round(window.height * 0.42)) }]
          : { width: PICKER_WIDTH, height: props.height ?? pickerHeight(window) },
        { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow },
      ]}
    >
      <View style={[styles.tabs, rule]}>
        {tabs.map(({ name, sign, at: place }) => (
          <GroupButton
            key={name}
            name={name}
            sign={sign}
            current={place === tabNow}
            onPress={() => {
              setActive(undefined);
              if (query === '') goTo(rows.starts[place] ?? 0);
              else {
                next.current = place;
                setTyped('');
              }
            }}
          />
        ))}
      </View>
      <View style={styles.find}>
        {/* The picker is paper in the dark too. */}
        <TalkThemeProvider name="daylight">
          <SearchField
            label="Search emoji"
            value={typed}
            onChange={(next) => {
              setTyped(next);
              setActive(undefined);
              setPointed(undefined);
              goTo(0);
              setScrolled(0);
            }}
            maxLength={40}
            autoFocus={!sheet}
            list={{ id: `${id}-all`, active: reached === undefined ? undefined : `${id}-${String(chosen)}`, onKey }}
            testID="emoji-search"
          />
        </TalkThemeProvider>
      </View>
      <ScrollView
        ref={scroll}
        style={styles.grows}
        keyboardShouldPersistTaps="always"
        scrollEventThrottle={32}
        onLayout={(event) => setSeen(event.nativeEvent.layout.height)}
        // Only whole rows count, or every dot of a scroll would draw the picker again.
        onScroll={(event) => setScrolled(Math.floor(event.nativeEvent.contentOffset.y / CELL) * CELL)}
        testID="emoji-scroll"
      >
        {all === undefined ? (
          <View style={styles.wait} accessibilityLiveRegion="polite">
            {list === 'failed' ? (
              <Text variant="notice" color={theme.menu.quiet}>
                The emoji did not load. Close this and open it again.
              </Text>
            ) : (
              <Spinner />
            )}
          </View>
        ) : rows.rows.length === 0 ? (
          <View style={styles.wait} accessibilityLiveRegion="polite">
            <Text variant="notice" color={theme.menu.quiet}>{`No emoji for “${query}”.`}</Text>
          </View>
        ) : (
          <View
            role="grid"
            nativeID={`${id}-all`}
            accessibilityLabel={query === '' ? 'All emoji' : 'Emoji that fit'}
            {...(Platform.OS === 'web' ? { tabIndex: 0 as const } : null)}
            aria-activedescendant={reached === undefined ? undefined : `${id}-${String(chosen)}`}
            // Reached with Tab, the keys start at the first emoji that can be seen.
            onFocus={() => {
              const top = rowsInView(rows, scrolled, seen).find((row) => row.kind === 'emoji' && row.top >= scrolled);
              if (active === undefined && top?.kind === 'emoji') setActive(top.first);
            }}
            onKeyDown={(event) => {
              const { key } = event.nativeEvent;
              if (key !== 'Escape' && onKey(key === ' ' ? 'Enter' : key, true)) event.preventDefault();
            }}
            style={[{ height: rows.height + SIDE }, noOutline]}
          >
            {rowsInView(rows, scrolled, seen).map((row) => (
              <Row
                key={row.top}
                row={row}
                id={id}
                columns={columns}
                tone={tone}
                inTone={all.inTone}
                active={row.kind === 'emoji' && reached?.row === row ? chosen : undefined}
                onPoint={setPointed}
                onPick={onPick}
              />
            ))}
          </View>
        )}
      </ScrollView>
      <View style={[styles.foot, rule]}>
        {tones ? (
          <View role="radiogroup" accessibilityLabel="Skin tone" style={styles.tones}>
            {TONE_NAMES.map((name, n) => (
              <FootButton
                key={name}
                role="radio"
                label={`Skin tone: ${name}`}
                checked={n === tone}
                sign={all?.inTone(HAND, n as SkinTone) ?? HAND.text}
                onPress={() => {
                  onTone(n as SkinTone);
                  setTones(false);
                }}
              />
            ))}
          </View>
        ) : (
          <>
            {note === undefined ? (
              <Text variant="meta" color={theme.menu.quiet} numberOfLines={1} style={styles.grows}>
                {named === undefined ? (sheet ? hint : 'Point at an emoji') : `:${named.code}:`}
              </Text>
            ) : (
              <View role="alert" style={[styles.grows, styles.note]}>
                <Text variant="meta" color={theme.menu.text}>
                  {note}
                </Text>
              </View>
            )}
            <FootButton
              role="button"
              label={`Skin tone: ${TONE_NAMES[tone]}`}
              sign={all?.inTone(HAND, tone) ?? HAND.text}
              onPress={() => setTones(true)}
            />
          </>
        )}
      </View>
    </View>
  );
}

/** The emoji the keys have reached shows where the focus is. */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

function GroupButton({
  name,
  sign,
  current,
  onPress,
}: {
  readonly name: string;
  readonly sign: string;
  readonly current: boolean;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      {...keepsCursor}
      accessibilityRole="button"
      accessibilityLabel={name}
      aria-current={current ? 'true' : undefined}
      onPress={onPress}
      style={[styles.tab, current ? styles.tabNow : null, focus.style]}
    >
      <View aria-hidden style={current ? null : styles.tabQuiet}>
        <Emoji look={{ text: sign }} size={24} />
      </View>
    </Pressable>
  );
}

function FootButton({
  role,
  label,
  checked,
  sign,
  onPress,
}: {
  readonly role: 'button' | 'radio';
  readonly label: string;
  readonly checked?: boolean | undefined;
  readonly sign: string;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      {...keepsCursor}
      role={role}
      accessibilityLabel={label}
      aria-checked={checked}
      onPress={onPress}
      style={[styles.hand, checked === true ? styles.tabNow : null, focus.style]}
    >
      <View aria-hidden>
        <Emoji look={{ text: sign }} size={26} />
      </View>
    </Pressable>
  );
}

const Row = memo(function Row({
  row,
  id,
  columns,
  tone,
  inTone,
  active,
  onPoint,
  onPick,
}: {
  readonly row: PickerRow<ListedEmoji>;
  readonly id: string;
  readonly columns: number;
  readonly tone: SkinTone;
  readonly inTone: EmojiList['inTone'];
  readonly active: number | undefined;
  readonly onPoint: (emoji: ListedEmoji) => void;
  readonly onPick: (emoji: ListedEmoji) => void;
}) {
  const theme = useTalkTheme();
  const place = [styles.row, { top: row.top, height: row.height }];
  if (row.kind === 'title')
    return (
      <View role="row" style={place}>
        <View role="rowheader" style={styles.title}>
          <Text variant="monoXs" color={theme.menu.quiet}>
            {row.name.toUpperCase()}
          </Text>
        </View>
      </View>
    );
  return (
    <View role="row" style={place}>
      {row.emoji.map((emoji, n) => (
        <Cell
          key={emoji.text}
          emoji={emoji}
          text={inTone(emoji, tone)}
          id={`${id}-${String(row.first + n)}`}
          width={`${String(100 / columns)}%`}
          active={active === row.first + n}
          onPoint={onPoint}
          onPick={onPick}
        />
      ))}
    </View>
  );
});

const Cell = memo(function Cell({
  emoji,
  text,
  id,
  width,
  active,
  onPoint,
  onPick,
}: {
  readonly emoji: ListedEmoji;
  /** As it goes into the message. */
  readonly text: string;
  readonly id: string;
  readonly width: `${string}%`;
  readonly active: boolean;
  readonly onPoint: (emoji: ListedEmoji) => void;
  readonly onPick: (emoji: ListedEmoji) => void;
}) {
  const [look] = drawnPieces(text);
  return (
    <Pressable
      {...keepsCursor}
      nativeID={id}
      role={'gridcell' as Role}
      accessibilityLabel={emoji.name}
      aria-selected={active}
      // The search field keeps the focus; the arrow keys go through the emoji from there.
      tabIndex={-1}
      onHoverIn={() => onPoint(emoji)}
      onPress={() => onPick(emoji)}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.cell,
        { width },
        active || hovered === true || pressed ? styles.cellNow : null,
      ]}
    >
      <View aria-hidden importantForAccessibility="no-hide-descendants">
        {typeof look === 'object' ? <Emoji look={look} size={32} /> : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  panel: { borderRadius: 22, overflow: 'hidden' },
  sheet: { width: '100%', borderRadius: 22 },
  tabs: {
    flexDirection: 'row',
    minHeight: 50,
    alignItems: 'center',
    paddingHorizontal: 6,
    borderBottomWidth: borderWidth.hairline,
  },
  tab: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabNow: { backgroundColor: universe.paper2 },
  tabQuiet: { opacity: 0.5 },
  find: { flexDirection: 'row', paddingHorizontal: SIDE, paddingTop: spacing[2], paddingBottom: spacing[1] },
  grows: { flex: 1 },
  wait: { padding: spacing[4], alignItems: 'center' },
  row: { position: 'absolute', left: SIDE, right: SIDE, flexDirection: 'row' },
  title: { flex: 1, justifyContent: 'flex-end', paddingBottom: 6, paddingLeft: 5 },
  cell: { height: CELL, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cellNow: { backgroundColor: universe.paper2 },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingLeft: 16,
    paddingRight: 8,
    borderTopWidth: borderWidth.hairline,
  },
  note: { paddingVertical: 6 },
  tones: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', marginLeft: -8 },
  hand: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
