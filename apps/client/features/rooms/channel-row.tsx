import { Pressable, StyleSheet, View } from 'react-native';
import { channelLine } from '@knowscroll/client-core';
import type { RoomChannelRow } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing, status } from '@knowscroll/design-tokens';
import { Icon, printedSurface, Text, useFocusRing, type IconName } from '@knowscroll/ui';

/** The glyph in front of a row: a # for a channel, the Feed's compass, the format of a Scroll or Reel thread, a question mark, scales for a debate. */
export function channelIcon(row: Pick<RoomChannelRow, 'kind' | 'root'>): IconName {
  switch (row.kind) {
    case 'general':
    case 'pinned':
      return 'hash';
    case 'feed':
      return 'find';
    case 'scroll': {
      const metadata =
        row.root?.status === 'available'
          ? row.root.metadata
          : row.root?.status === 'corrected'
            ? row.root.current.metadata
            : undefined;
      return metadata?.kind === 'reel' ? 'reel' : 'scroll';
    }
    case 'question':
      return 'ask';
    case 'debate':
      return 'scales';
    case 'topic':
      return 'talk';
  }
}

/** The red dot: something here the person has not seen. A word for a screen reader, never colour alone. */
export function NewDot({ testID }: { readonly testID?: string }) {
  return <View accessible role="img" accessibilityLabel="new" style={styles.dot} testID={testID} />;
}

/** "Live", the tag a running Watch together carries. The only other tag a row may wear is "New". */
export function LiveTag() {
  return (
    <View style={styles.live} testID="channel-live">
      <Text variant="label" color={content.onAccent}>
        Live
      </Text>
    </View>
  );
}

/**
 * One row of the channel list, one shape for everything (V5_04 board 2): an icon, a name, one small line, a red dot when something
 * is new and a tag only for a live Watch together. The row you are in is marked and says so to a screen reader.
 */
export function ChannelRow({
  icon,
  name,
  line,
  isNew,
  live,
  selected,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly name: string;
  readonly line?: string | undefined;
  readonly isNew?: boolean;
  readonly live?: boolean;
  readonly selected?: boolean;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      role="link"
      onPress={onPress}
      aria-current={selected === true ? 'page' : undefined}
      // The yellow selected row carries ink in both appearances (#666).
      {...(selected === true ? printedSurface() : {})}
      style={[styles.row, selected === true ? styles.selected : null, focus.style]}
      testID={testID}
    >
      <View style={styles.glyph} aria-hidden importantForAccessibility="no-hide-descendants">
        <Icon name={icon} size={18} color={content.ink} />
      </View>
      <View style={styles.text}>
        <Text variant="ui" numberOfLines={2}>
          {name}
        </Text>
        {line === undefined ? null : (
          <Text variant="metaS" color={content.ink2} numberOfLines={1}>
            {line}
          </Text>
        )}
      </View>
      {live === true ? <LiveTag /> : null}
      {isNew === true ? <NewDot testID={`${testID}-new`} /> : null}
    </Pressable>
  );
}

/** A row of the list for a channel or thread the server sent, with its line worded from the row's own fields. */
export function RoomChannelRowView({
  row,
  now,
  selected,
  onPress,
}: {
  readonly row: RoomChannelRow;
  readonly now: Date;
  readonly selected: boolean;
  readonly onPress: (row: RoomChannelRow) => void;
}) {
  return (
    <ChannelRow
      icon={channelIcon(row)}
      name={row.kind === 'feed' ? 'Feed' : row.kind === 'general' ? 'general' : row.title}
      line={channelLine(row, now)}
      isNew={row.isNew}
      selected={selected}
      onPress={() => onPress(row)}
      testID={`channel-row-${row.discussionId}`}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: radius.md,
  },
  selected: { backgroundColor: content.continue },
  glyph: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.thumb,
    borderWidth: borderWidth.hairline,
    borderColor: content.rule,
    backgroundColor: content.paper2,
  },
  text: { flex: 1, minWidth: 0, gap: spacing['0.5'] },
  dot: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: status.danger.fill },
  live: {
    paddingHorizontal: spacing[2],
    paddingVertical: spacing['0.5'],
    borderRadius: radius.pill,
    backgroundColor: status.danger.fill,
  },
});
