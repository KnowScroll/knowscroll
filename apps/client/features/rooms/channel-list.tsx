import { Children, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { skyLine, watchChip, type RoomChannelsState } from '@knowscroll/client-core';
import { ROOM_STARS_PER_CONSTELLATION, type RoomChannelRow, type RoomView } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Icon, IconButton, Skeleton, Text } from '@knowscroll/ui';
import { ChannelRow, RoomChannelRowView } from './channel-row';
import { RoomBand } from './identity/room-band';
import { RoomEmblem } from './identity/room-emblem';
import { isCurrentRow, type CurrentChannel } from './room-links';
import { RULE_WORDS } from './room-parts';

type Member = Extract<RoomView, { status: 'member' }>;

/** The room's sky as seven stars and "3 of 7": no word about how many people did anything. */
function SkyLine({ sky }: { readonly sky: Member['sky'] }) {
  return (
    <View
      accessible
      role="img"
      accessibilityLabel={`Room sky: ${String(sky.lit)} of ${String(ROOM_STARS_PER_CONSTELLATION)} stars`}
      style={styles.skyRow}
      testID="channel-list-sky"
    >
      {Array.from({ length: ROOM_STARS_PER_CONSTELLATION }, (_, index) => (
        <Icon key={index} name="star" size={12} color={index < sky.lit ? content.ink : content.rule} />
      ))}
      <Text variant="monoXs" color={content.ink2} style={styles.skyWords}>
        {skyLine(sky)}
      </Text>
    </View>
  );
}

/** What a heading over a group of rows looks like: small, quiet, and a heading for a screen reader. */
function Section({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: { readonly label: string; readonly words: string; readonly onPress: () => void } | undefined;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text variant="monoXs" color={content.ink2} heading={3}>
          {title}
        </Text>
        {action === undefined ? null : (
          <Pressable
            role="link"
            accessibilityLabel={action.label}
            onPress={action.onPress}
            style={styles.sectionAction}
            testID="channel-list-all"
          >
            <Text variant="monoXs" color={content.ink2}>
              {action.words}
            </Text>
            <Icon name="forward" size={12} color={content.ink2} />
          </Pressable>
        )}
      </View>
      <View role="list" accessibilityLabel={title} style={styles.rows}>
        {Children.toArray(children).map((child, index) => (
          <View key={index} role="listitem">
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * One list for the room (V5_P02): a live Watch together row first, then Channels (General, the Feed once it holds a post, pinned
 * topics), then Threads with "All N" opening the whole list. Every row has the same shape and the person's own dot says what is new.
 * A room that has nothing but General shows General and who lives there (V5_03 "Day 1"); the list never shows a section it has
 * no row for. It is a navigation landmark, the same in the phone's sheet and the desktop's left pane.
 */
export function ChannelList({
  view,
  channels,
  current,
  onOpen,
  onWatch,
  onAllThreads,
  onRoomMenu,
}: {
  readonly view: Member;
  readonly channels: RoomChannelsState;
  readonly current: CurrentChannel;
  readonly onOpen: (row: RoomChannelRow) => void;
  /** Goes to the Watch together stage in General: it is on, or a Reel can be started. */
  readonly onWatch: () => void;
  readonly onAllThreads: () => void;
  readonly onRoomMenu: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const list = channels.view;
  const { identity } = view.room;
  // While the list has not arrived (or cannot), General is still there: this never says a room has nothing when it could not ask.
  const fallbackGeneral: RoomChannelRow = {
    discussionId: view.general.discussionId,
    kind: 'general',
    title: view.general.title,
    isNew: false,
    lastActivityAt: view.general.lastActivityAt,
  };
  const channelRows = list?.channels ?? [fallbackGeneral];
  const watchStart = watchChip(view.watch);
  const watch = list?.watch;
  return (
    <View role="navigation" accessibilityLabel={`${view.room.name}: channels and threads`} testID="channel-list">
      <RoomBand identity={identity} style={styles.band} testID="channel-list-band">
        {(tone) => (
          <>
            <View style={styles.bandTop}>
              {identity === undefined ? (
                <View style={[styles.emblemFallback, { borderColor: tone.edge }]} aria-hidden>
                  <Icon name="universe" size={24} color={tone.ink} />
                </View>
              ) : (
                <RoomEmblem kit={identity.kit} size={44} testID="channel-list-emblem" />
              )}
              <View style={styles.bandText}>
                <Text variant="monoXs" color={tone.inkSoft}>
                  {view.room.kind === 'private' ? 'A private room' : `A room · ${RULE_WORDS[view.room.joinRule]}`}
                </Text>
                <Text variant="title" color={tone.ink} numberOfLines={2}>
                  {view.room.name}
                </Text>
              </View>
              <IconButton
                icon="more"
                label="Room menu"
                variant="onSpace"
                onPress={onRoomMenu}
                testID="room-menu-open"
              />
            </View>
          </>
        )}
      </RoomBand>
      {view.room.kind === 'private' ? null : (
        <View style={styles.skyFrame}>
          <SkyLine sky={view.sky} />
        </View>
      )}
      {watch === undefined && watchStart === undefined ? null : (
        <View style={styles.watch} role="list" accessibilityLabel="Watch together">
          <View role="listitem">
            <ChannelRow
              icon="tv"
              name="Watch together"
              line={watch === undefined ? watchStart?.detail : watch.title}
              live={watch !== undefined}
              onPress={onWatch}
              testID="channel-watch"
            />
          </View>
        </View>
      )}
      <Section title="Channels">
        {channelRows.map((row) => (
          <RoomChannelRowView
            key={row.discussionId}
            row={row}
            now={now}
            selected={isCurrentRow(row, current)}
            onPress={onOpen}
          />
        ))}
      </Section>
      {list === undefined ? (
        <View style={styles.quiet} accessibilityLiveRegion="polite">
          {channels.phase === 'loading' ? (
            <Skeleton rows={2} label="Loading channels" />
          ) : (
            <Text variant="bodyS" color={content.ink2}>
              The list isn’t available right now. Check your connection.
            </Text>
          )}
        </View>
      ) : list.threads.rows.length === 0 ? null : (
        <Section
          title="Threads"
          action={{
            label: `All ${String(list.threads.total)} threads`,
            words: `All ${String(list.threads.total)}`,
            onPress: onAllThreads,
          }}
        >
          {list.threads.rows.map((row) => (
            <RoomChannelRowView
              key={row.discussionId}
              row={row}
              now={now}
              selected={isCurrentRow(row, current)}
              onPress={onOpen}
            />
          ))}
        </Section>
      )}
      {view.inhabitants.length === 0 ? null : (
        <Text variant="metaS" color={content.ink2} style={styles.residents} testID="channel-list-residents">
          {`${view.inhabitants.map((entry) => entry.name).join(' and ')} live${view.inhabitants.length === 1 ? 's' : ''} here`}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { gap: spacing[2], padding: spacing[3], borderRadius: radius.lg, overflow: 'hidden' },
  bandTop: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  bandText: { flex: 1, minWidth: 0, gap: spacing['0.5'] },
  emblemFallback: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
  },
  skyFrame: { paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  skyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['0.5'] },
  skyWords: { marginLeft: spacing[2] },
  watch: { paddingTop: spacing[1] },
  section: { gap: spacing[1], paddingTop: spacing[3] },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[3],
  },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: spacing['0.5'], minHeight: 32 },
  rows: { gap: spacing['0.5'] },
  quiet: { padding: spacing[3] },
  residents: { paddingHorizontal: spacing[3], paddingTop: spacing[4] },
});
