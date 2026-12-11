import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { liveChips, questionsChip, skyLine, watchChip } from '@knowscroll/client-core';
import type { RoomLiveEvent, RoomQuestions, RoomSky, RoomTodayStrip, RoomWatchStrip } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Icon, Text } from '@knowscroll/ui';
import { OrbitRing } from './orbit-ring';
import { discussionHref, todayHref } from './room-links';
import { SkySheet } from './sky-sheet';

/** One pill of the strip: at least 44 px tall, with words, never colour alone. */
function Chip({
  label,
  detail,
  onPress,
  testID,
  accessibilityLabel,
  star,
  agent,
  fitLabel,
}: {
  readonly label: string;
  readonly detail?: string | undefined;
  readonly onPress: () => void;
  readonly testID: string;
  readonly accessibilityLabel: string;
  readonly star?: boolean;
  /** The chip is an AI's: the ring that marks an agent is drawn before its name, as on every AI label (D-279). */
  readonly agent?: boolean;
  /** A long label gives way (a name is cut with an ellipsis) so the detail, which carries the time, is always whole. */
  readonly fitLabel?: boolean;
}) {
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.chip}
      testID={testID}
    >
      {star === true ? <Icon name="star" size={16} color={content.ink} /> : null}
      {agent === true ? <OrbitRing size={16} /> : null}
      <Text variant="label" numberOfLines={1} style={fitLabel === true ? styles.fitLabel : undefined}>
        {label}
      </Text>
      {detail === undefined ? null : (
        <Text
          variant="bodyS"
          color={content.ink2}
          numberOfLines={1}
          style={fitLabel === true ? styles.keepDetail : styles.detail}
        >
          {detail}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * The Now strip under the room's band (R3 A): Watch together when a Reel can be started on the stage, the questions that wait for a
 * person, Today, with its question when an operator approved one, the Feed when a resident has posted a find, and the room's sky.
 * None is a count of people. Watch together opens the stage sheet, the questions their shelf, Today the daily channel, the Feed the
 * residents' finds, the sky the constellation and its name vote.
 */
export function NowStrip({
  scope,
  roomId,
  roomName,
  today,
  sky,
  live,
  onOpenFeed,
  watch,
  onWatch,
  questions,
  canAsk,
  onQuestions,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  /** The room's name, for the person's own flair card in the sky ("You in Space room"). */
  readonly roomName?: string | undefined;
  readonly today: RoomTodayStrip | undefined;
  readonly sky: RoomSky;
  /** What happened in the Feed lately, newest first, at most three: who posted and who replied (D-276). Absent when nothing did. */
  readonly live?: readonly RoomLiveEvent[] | undefined;
  /** Opens the room's Feed tab in place. */
  readonly onOpenFeed?: () => void;
  /** A Reel can be watched together (v3 R-10). The chip is not drawn while one is on: the stage above says so. */
  readonly watch?: RoomWatchStrip | undefined;
  readonly onWatch?: () => void;
  /** Questions waiting for a person; the chip says how many only when some do, and otherwise offers to leave one. */
  readonly questions?: RoomQuestions | undefined;
  readonly canAsk?: boolean;
  readonly onQuestions?: () => void;
}) {
  const watchOf = watchChip(watch);
  const liveOf = liveChips(live, new Date());
  const waiting = questionsChip(questions);
  const askChip = waiting ?? (canAsk === true ? { label: 'Ask', detail: 'Leave a question' } : undefined);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <View testID="now-strip" role="group" accessibilityLabel="Now in this room">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {watchOf === undefined ? null : (
          <Chip
            label={watchOf.label}
            detail={watchOf.detail}
            accessibilityLabel={`${watchOf.label}, ${watchOf.detail}`}
            onPress={() => onWatch?.()}
            testID="now-watch"
          />
        )}
        {askChip === undefined ? null : (
          <Chip
            label={askChip.label}
            detail={askChip.detail}
            accessibilityLabel={`${askChip.label}, ${askChip.detail}`}
            onPress={() => onQuestions?.()}
            testID="now-questions"
          />
        )}
        {today === undefined ? null : (
          <Chip
            label="Today"
            detail={today.prompt}
            accessibilityLabel={`Today${today.prompt === undefined ? '' : `, ${today.prompt}`}`}
            onPress={() => router.push(todayHref(roomId))}
            testID="now-today"
          />
        )}
        {liveOf.map((chip, index) => (
          <Chip
            key={chip.key}
            label={chip.label}
            detail={chip.detail}
            accessibilityLabel={`Feed, ${chip.spoken}`}
            agent={chip.agent !== undefined}
            fitLabel
            onPress={() => router.push(discussionHref(roomId, chip.discussionId))}
            testID={index === 0 ? 'now-feed' : `now-feed-${String(index)}`}
          />
        ))}
        <Chip label="Feed" accessibilityLabel="Open the Feed" onPress={() => onOpenFeed?.()} testID="now-feed-open" />
        <Chip
          star
          label={skyLine(sky)}
          accessibilityLabel={`Room sky, ${skyLine(sky)} stars`}
          onPress={() => setOpen(true)}
          testID="now-sky"
        />
      </ScrollView>
      <SkySheet scope={scope} roomId={roomId} roomName={roomName} visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing[2], paddingHorizontal: spacing[4], paddingVertical: spacing[2] },
  chip: {
    minHeight: 44,
    maxWidth: 280,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.pill,
    backgroundColor: content.paper,
  },
  detail: { flexShrink: 1 },
  fitLabel: { flexShrink: 1 },
  keepDetail: { flexShrink: 0 },
});
