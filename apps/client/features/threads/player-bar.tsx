import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import { formatClock } from '@knowscroll/client-core';
import type { ThreadEpisode } from '@knowscroll/contracts';
import { borderWidth, radius, spacing, youColour } from '@knowscroll/design-tokens';
import {
  Icon,
  IconButton,
  linkPress,
  linkSemantics,
  PressScale,
  Text,
  useFocusRing,
  useHeight,
  useTalkTheme,
  type IconName,
  type ReelPlaybackView,
} from '@knowscroll/ui';
import { hasPartWorld, PaintedWorld } from './part-world';
import { BAR, SLOT, TOOL } from './use-player-fold';
import type { PlayerState } from './use-thread-player';

/** What the button of the bar does. A Reel that is still opening will play, so it shows what the button does then. */
const pressOf = (state: PlayerState, status: ReelPlaybackView['status'] | undefined) =>
  (status === 'error'
    ? { icon: 'retry', label: 'Retry' }
    : state === 'paused' || state === 'ended'
      ? { icon: 'play', label: 'Play' }
      : { icon: 'pause', label: 'Pause' }) satisfies { readonly icon: IconName; readonly label: string };

/** The bar of a thread's player (D-509): which part it is and how long, how far it is, play and pause, and away. */
export function PlayerBar({
  episode,
  playback,
  state,
  folded,
  onFold,
  onToggle,
  onAway,
  onHeight,
  ...handlers
}: ViewProps & {
  readonly episode: ThreadEpisode;
  readonly playback: ReelPlaybackView | undefined;
  readonly state: PlayerState;
  readonly folded: boolean;
  readonly onFold: () => void;
  readonly onToggle: () => void;
  readonly onAway: () => void;
  /** How high its words make it. */
  readonly onHeight: (height: number) => void;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const height = useHeight(onHeight);
  const { part, title, assetId } = episode;
  const failed = state === 'failed';
  const interrupted = folded && playback?.status === 'error';
  const about = [
    part === undefined ? undefined : `Part ${String(part)}`,
    'Reel',
    playback === undefined ? undefined : formatClock(playback.durationMs),
  ];
  const far = playback === undefined ? 0 : Math.min(1, playback.positionMs / playback.durationMs);
  const button = {
    variant: 'plain',
    size: 44,
    color: theme.bar.text,
    surface: theme.name === 'daylight' ? 'light' : 'dark',
  } as const;
  const words = (
    <>
      <Text variant="monoXs" color={theme.textQuiet} numberOfLines={1} style={styles.about}>
        {interrupted ? 'Playback interrupted' : about.filter((words) => words !== undefined).join(' · ')}
      </Text>
      <Text variant="uiS" color={theme.bar.text} numberOfLines={1}>
        {title}
      </Text>
      <View aria-hidden style={[styles.track, { backgroundColor: theme.bar.edge }]}>
        <View style={[styles.line, { width: `${String(Math.round(far * 1000) / 10)}%` }]} testID="player-line" />
      </View>
    </>
  );
  return (
    <View style={styles.bar} {...handlers} {...height} testID="player-bar">
      <View style={styles.slot} aria-hidden>
        {hasPartWorld(episode) ? <PaintedWorld assetId={assetId} size={SLOT.size} /> : null}
      </View>
      {failed ? (
        <View style={styles.words}>{words}</View>
      ) : (
        <Pressable
          {...focus.props}
          role="button"
          accessibilityLabel={folded ? 'Open the player' : 'Fold the player'}
          aria-expanded={!folded}
          onPress={onFold}
          style={[styles.words, focus.style]}
        >
          {words}
        </Pressable>
      )}
      {failed ? null : <IconButton {...button} {...pressOf(state, playback?.status)} onPress={onToggle} />}
      <IconButton {...button} icon="close" label="Put the player away" onPress={onAway} />
    </View>
  );
}

/** A round button beside the picture. With an address it is a link. */
export function PlayerTool({
  icon,
  label,
  href,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly href?: string;
  readonly onPress: () => void;
  readonly testID?: string;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  return (
    <PressScale
      {...focus.props}
      {...(href === undefined
        ? { accessibilityRole: 'button' as const, onPress }
        : { ...linkSemantics(true), ...linkPress({ href, onNavigate: onPress }) })}
      accessibilityLabel={label}
      testID={testID}
      style={[styles.tool, { backgroundColor: theme.capsule.fill, borderColor: theme.capsule.edge }, focus.style]}
    >
      <Icon name={icon} size={20} color={theme.bar.text} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: BAR, flexDirection: 'row', alignItems: 'center', paddingLeft: SLOT.left, paddingRight: spacing[1] },
  /** The small round picture comes over it. */
  slot: { width: SLOT.size, height: SLOT.size },
  words: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    justifyContent: 'center',
    marginVertical: 7,
    marginLeft: spacing['2.5'],
    borderRadius: radius.card,
  },
  about: { textTransform: 'uppercase' },
  track: { height: 3, marginTop: 5, borderRadius: 2, overflow: 'hidden' },
  line: { height: 3, borderRadius: 2, backgroundColor: youColour.face },
  tool: {
    width: TOOL.size,
    height: TOOL.size,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
});
