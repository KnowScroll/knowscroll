import { StyleSheet, View } from 'react-native';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { BottomSheet, Text } from '@knowscroll/ui';
import { useMadeToOrder } from '../../providers/made-to-order';
import type { Part } from '../access/feature-parts';
import { useShows } from '../access/shown';

/** What is said instead of a line while a part that the line names is not there. */
interface Without {
  readonly part: Part;
  readonly words: string;
}

interface Shortcut {
  /** The keys as drawn, one chip each; keys pressed together are joined with "+". */
  readonly keys: readonly string[];
  /** The same keys in words, which is what a screen reader hears. */
  readonly spoken: string;
  readonly action: string;
  readonly without?: Without;
  /** Listed only while the Scrolls made to order are on (D-436): the key is not wired, so it is not promised, while they are off. */
  readonly madeToOrder?: true;
  /** Listed only while this part of the app is there (feature control, D-522). */
  readonly part?: Part;
}

interface ShortcutGroup {
  readonly title: string;
  /** Where the keys work: a key listens only while its own part has focus, never on the whole page. */
  readonly where: string;
  readonly without?: Without;
  readonly part?: Part;
  readonly shortcuts: readonly Shortcut[];
}

/**
 * Every key the app listens to, by where it works. Keys act only while the part they belong to has
 * focus (the Reel stage, the map, an episode list, the message box), so no single-character key
 * fires from anywhere else on the page (WCAG 2.1.4). Add a row here in the same change that adds a key.
 */
export const KEYBOARD_MAP: readonly ShortcutGroup[] = [
  {
    title: 'Everywhere',
    where: 'Any screen',
    shortcuts: [
      { keys: ['Tab'], spoken: 'Tab', action: 'Move to the next control; Shift+Tab goes back' },
      { keys: ['Enter'], spoken: 'Enter', action: 'Open a link or press a button' },
      { keys: ['Space'], spoken: 'Space', action: 'Press the focused button' },
      { keys: ['Esc'], spoken: 'Escape', action: 'Close a sheet, a dialog or an open card' },
    ],
  },
  {
    title: 'Covers',
    where: 'While a cover is on the screen and nothing else is focused',
    shortcuts: [
      { keys: ['↓', 'J'], spoken: 'Down arrow or J', action: 'The next cover' },
      { keys: ['↑', 'K'], spoken: 'Up arrow or K', action: 'The cover before' },
      { keys: ['Enter'], spoken: 'Enter', action: 'Open the cover' },
      { keys: ['Esc'], spoken: 'Escape', action: 'Back' },
    ],
  },
  {
    title: 'Reel',
    where: 'While the video is focused (Tab to it, or click it)',
    part: 'keys:video',
    shortcuts: [
      { keys: ['↓', 'J'], spoken: 'Down arrow or J', action: 'The next subject' },
      { keys: ['↑', 'K'], spoken: 'Up arrow or K', action: 'The Reel before, or back' },
      {
        keys: ['←', '→'],
        spoken: 'Left and right arrow',
        action: 'Along the thread: the part before, and the next part or another angle when there is none',
      },
      { keys: ['Space'], spoken: 'Space', action: 'Play or pause' },
    ],
  },
  {
    title: 'Scroll reader',
    where: 'While the Scroll is focused (Tab to it, or click it)',
    shortcuts: [
      { keys: ['↓', 'J'], spoken: 'Down arrow or J', action: 'Read on' },
      { keys: ['↑', 'K'], spoken: 'Up arrow or K', action: 'Read back' },
      { keys: ['Space', 'PgDn'], spoken: 'Space or Page Down', action: 'Down a screen; Shift+Space goes up one' },
      { keys: ['PgUp'], spoken: 'Page Up', action: 'Up a screen' },
      { keys: ['Home', 'End'], spoken: 'Home or End', action: 'The start of the Scroll, or its end' },
      { keys: ['→'], spoken: 'Right arrow', action: 'The next Part' },
      { keys: ['←'], spoken: 'Left arrow', action: 'Back to the Part before' },
      { keys: ['N'], spoken: 'N', action: 'A new topic in the same format' },
      { keys: ['U'], spoken: 'U', action: 'Your Universe', part: 'keys:universe' },
      {
        keys: ['A', '?'],
        spoken: 'A or question mark',
        action: 'Ask about this (while reading a Scroll; also the first row of •••)',
        madeToOrder: true,
      },
      {
        keys: ['1', '2', '3'],
        spoken: '1, 2 or 3',
        action: 'In the Ask sheet: pick a suggested question',
        madeToOrder: true,
      },
      { keys: ['T'], spoken: 'T', action: 'Text version: every picture as words' },
      { keys: ['F'], spoken: 'F', action: 'Switch between Reel and Scroll', part: 'keys:format' },
      { keys: ['L'], spoken: 'L', action: 'In Explore: like this Scroll, or take the like back (the ♡ at the foot)' },
      {
        keys: ['S'],
        spoken: 'S',
        action: 'In Explore and on a Scroll’s own page: save this Scroll, or take it out of Saved',
      },
      {
        keys: ['H'],
        spoken: 'H',
        action: 'Share a moment: the paragraph being read (Share at the foot)',
        part: 'keys:moment',
      },
      { keys: ['R'], spoken: 'R', action: 'Report something wrong here' },
    ],
  },
  {
    title: 'Reel and Scroll switch',
    where: 'While the switch is focused',
    part: 'keys:format',
    shortcuts: [{ keys: ['←', '→'], spoken: 'Left and right arrow', action: 'Choose Reel or Scroll' }],
  },
  {
    title: 'Universe',
    where: 'While the keyboard is on the Universe screen: the map, its places, the rail, the chips or the header',
    part: 'keys:universe',
    shortcuts: [
      { keys: ['←', '↑', '→', '↓'], spoken: 'Arrow keys', action: 'Pan' },
      { keys: ['+', '−'], spoken: 'Plus and minus', action: 'Zoom in and out' },
      { keys: ['Home'], spoken: 'Home', action: 'Fit the whole map' },
      { keys: ['/'], spoken: 'Slash', action: 'Search places' },
      {
        keys: ['Esc'],
        spoken: 'Escape',
        action: 'Close the card or sheet that is open; with none open, step up one level (region, planet, system, map)',
      },
    ],
  },
  {
    title: 'Universe search',
    where: 'While the search field is focused',
    part: 'keys:universe',
    shortcuts: [
      { keys: ['↑', '↓'], spoken: 'Up and down arrow', action: 'Move to the previous or next result' },
      {
        keys: ['Enter'],
        spoken: 'Enter',
        action: 'Fly to the lit result, or open the room',
        without: { part: 'keys:rooms', words: 'Fly to the lit result' },
      },
    ],
  },
  {
    title: 'Universe orbit dial',
    where: 'While a wheel of the dial is focused (Tab to it)',
    part: 'keys:universe',
    shortcuts: [
      {
        keys: ['←', '→'],
        spoken: 'Left and right arrow',
        action: 'Turn the wheel to the previous or next system or planet',
      },
    ],
  },
  {
    title: 'Talk',
    where: 'While the message box is focused, or the parts of a thread in a room',
    without: { part: 'keys:rooms', words: 'While the message box is focused' },
    part: 'keys:talk',
    shortcuts: [
      { keys: ['Enter'], spoken: 'Enter', action: 'Send the message' },
      { keys: ['Shift', 'Enter'], spoken: 'Shift and Enter', action: 'New line' },
      {
        keys: ['↑', '↓', '←', '→'],
        spoken: 'Up, down, left and right arrow',
        action: 'Previous and next part, in a room’s thread',
        part: 'keys:rooms',
      },
    ],
  },
  {
    title: 'Room tabs',
    where: 'While a tab of the room’s General, Feed and Topics bar is focused (Tab to it)',
    part: 'keys:rooms',
    shortcuts: [
      {
        keys: ['←', '→'],
        spoken: 'Left and right arrow',
        action: 'Open the previous or next tab: General, Feed or Topics',
      },
      { keys: ['Home', 'End'], spoken: 'Home or End', action: 'Open the first tab or the last' },
    ],
  },
  {
    title: 'Talk messages',
    where: 'While a message’s options button is focused (Tab to it; it shows on hover or focus)',
    part: 'keys:talk',
    shortcuts: [
      { keys: ['R'], spoken: 'R', action: 'Reply to the message; the reply waits above the message box' },
      { keys: ['E'], spoken: 'E', action: 'Open the message menu: the five reactions, Copy and Report' },
      { keys: ['Esc'], spoken: 'Escape', action: 'In the message box, cancel the reply; in the menu, close it' },
    ],
  },
];

function Keys({ shortcut }: { readonly shortcut: Shortcut }) {
  return (
    <View aria-hidden style={styles.keys}>
      {shortcut.keys.map((key) => (
        <View key={key} style={styles.key}>
          <Text variant="metaS">{key}</Text>
        </View>
      ))}
    </View>
  );
}

/** The keyboard map as a sheet: reachable from Account and from the desktop Explore footer. */
export function KeyboardMapSheet({ visible, onClose }: { readonly visible: boolean; readonly onClose: () => void }) {
  return (
    <BottomSheet visible={visible} title="Keyboard shortcuts" onClose={onClose}>
      {visible ? <ShortcutGroups /> : null}
    </BottomSheet>
  );
}

/** The groups, drawn only while the sheet is open, so the made-to-order switch is read only when someone looks at the keys (D-436). */
function ShortcutGroups() {
  const madeToOrder = useMadeToOrder();
  const shows = useShows();
  const there = ({ part }: { readonly part?: Part }) => part === undefined || shows(part);
  const say = (words: string, without: Without | undefined) =>
    without === undefined || shows(without.part) ? words : without.words;
  return (
    <View style={styles.groups}>
      {KEYBOARD_MAP.filter(there).map((group) => (
        <View key={group.title} role="group" aria-label={group.title} style={styles.group}>
          <Text variant="ui" heading={3}>
            {group.title}
          </Text>
          <Text variant="meta" color={content.ink2}>
            {say(group.where, group.without)}
          </Text>
          <View role="list" style={styles.list}>
            {group.shortcuts
              .filter((shortcut) => there(shortcut) && (madeToOrder || shortcut.madeToOrder !== true))
              .map((shortcut) => (
                <View
                  key={shortcut.spoken}
                  role="listitem"
                  accessible
                  accessibilityLabel={`${shortcut.spoken}: ${say(shortcut.action, shortcut.without)}`}
                  style={styles.row}
                >
                  <Keys shortcut={shortcut} />
                  <View aria-hidden style={styles.action}>
                    <Text variant="bodyS">{say(shortcut.action, shortcut.without)}</Text>
                  </View>
                </View>
              ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: spacing[5], paddingBottom: spacing[4] },
  group: { gap: spacing[1] },
  list: { gap: spacing[2], paddingTop: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], flexWrap: 'wrap' },
  keys: { flexDirection: 'row', gap: spacing[1], minWidth: 96 },
  key: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: spacing['1.5'],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.tag,
    borderWidth: borderWidth.light,
    borderColor: content.ink,
    backgroundColor: content.paper,
  },
  action: { flex: 1, minWidth: 160 },
});
