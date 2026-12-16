import { useRouter } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Animated as Moved,
  Keyboard,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
  type ViewProps,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { partTitle, type AccountScope } from '@knowscroll/client-core';
import type { ReelDocument, ThreadEpisode } from '@knowscroll/contracts';
import { borderWidth, spacing, talkMotion } from '@knowscroll/design-tokens';
import {
  glassBlur,
  SlideIn,
  Text,
  useFocusOnMount,
  useHeight,
  useTalkTheme,
  type ReelControls,
  type ReelPlaybackView,
  type ReelPositionHandle,
} from '@knowscroll/ui';
import { useChatSides } from '../conversations/use-chat-sides';
import { useFlickAway } from '../conversations/use-flick-away';
import { PlayerBar, PlayerTool } from './player-bar';
import { FINISHED_MARGIN_MS, ReelEncounter } from './reel-encounter';
import { BAR, pictureSize, TOOL, usePlayerFold } from './use-player-fold';
import type { PlayerState } from './use-thread-player';

export interface ThreadPlayerProps {
  readonly scope: AccountScope;
  /** The Reel the person chose to watch. */
  readonly episode: ThreadEpisode;
  /** Another thing is on top (a sheet): the player pauses, and plays on after it. */
  readonly paused: boolean;
  /** The screen's handle on the playing Reel, to read where it is when a moment is shared. */
  readonly positionRef: RefObject<ReelPositionHandle | null>;
  /** The screen's handle to play and pause it with a button of its own. */
  readonly controlsRef: RefObject<ReelControls | null>;
  readonly onState: (state: PlayerState) => void;
  /** Tells the thread that this person is on the part, or finished it. Absent where a thread has no places. */
  readonly onPlace: ((part: number, state: 'on' | 'finished') => void) | undefined;
  /** It is open: the revision that is playing, and how long it is. */
  readonly onOpened: (document: ReelDocument) => void;
  /** Opens H03's "Share a moment" for the Reel that is playing. */
  readonly onShareMoment: () => void;
  /** It has gone. */
  readonly onClose: () => void;
}

/** A sheet has gone by then, and another one that it opens is there. */
const UNCOVERED_MS = talkMotion.exit.duration + talkMotion.fade.duration;

const stateOf = (playback: ReelPlaybackView | undefined): PlayerState => {
  if (playback === undefined) return 'opening';
  const left = playback.durationMs - playback.positionMs;
  if (left <= 0) return 'ended';
  if (playback.playing) return 'playing';
  if (playback.status === 'loading') return 'opening';
  return left <= FINISHED_MARGIN_MS ? 'ended' : 'paused';
};

/** Tells the player outside the picture what is playing in it. */
function Tells({
  playback,
  to,
}: {
  readonly playback: ReelPlaybackView;
  readonly to: (now: ReelPlaybackView) => void;
}) {
  const tell = useEffectEvent(() => to(playback));
  const { positionMs, durationMs, playing, status, muted } = playback;
  useEffect(() => tell(), [positionMs, durationMs, playing, status, muted]);
  return null;
}

/** The words under the picture, or in its place. */
function Foot({ onHeight, ...view }: ViewProps & { readonly onHeight: (height: number) => void }) {
  return <View {...view} {...useHeight(onHeight)} testID="player-foot" />;
}

/**
 * A Reel of the thread, playing over its messages (D-509). It is there only after the person pressed Watch, so it plays at
 * once. It comes with its picture under one bar. A press on the bar folds it to that bar alone, where the picture plays on,
 * small and round; × or a flick up puts it away. The keyboard folds it too. Its part is told to the thread once it is open,
 * and once it has played to its last second. Like and Save are on the full screen.
 */
export function ThreadPlayer({
  scope,
  episode,
  paused,
  positionRef,
  controlsRef,
  onState,
  onPlace,
  onOpened,
  onShareMoment,
  onClose,
}: ThreadPlayerProps) {
  const router = useRouter();
  const theme = useTalkTheme();
  const sides = useChatSides().box;
  const { part, assetId } = episode;
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wantsFolded, setFolded] = useState(false);
  const [away, setAway] = useState(false);
  const [playback, setPlayback] = useState<ReelPlaybackView>();
  const folded = wantsFolded && !failed;
  const state = failed ? 'failed' : stateOf(playback);
  // The button that opened it may be gone now, so the player has the focus itself.
  const region = useRef<HostInstance>(null);
  useFocusOnMount(region);
  useEffect(() => {
    const keyboard = Keyboard.addListener('keyboardDidShow', () => setFolded(true));
    return () => keyboard.remove();
  }, []);
  const tell = useEffectEvent(onState);
  useEffect(() => tell(state), [state]);

  // Closing a sheet gives back what it stopped (D-006 k), and never starts what stood still (D-287). One sheet often makes way
  // for another, so the Reel waits until nothing has been on top of it for a moment.
  const stopped = useRef(false);
  const stops = useEffectEvent(() => {
    stopped.current ||= state === 'playing' || state === 'opening';
  });
  const goesOn = useEffectEvent(() => {
    const plays = positionRef.current?.capture()?.playing === true;
    if (stopped.current && !plays) controlsRef.current?.toggle();
    stopped.current = false;
  });
  useEffect(() => {
    if (paused) return void stops();
    const uncovered = setTimeout(() => goesOn(), UNCOVERED_MS);
    return () => clearTimeout(uncovered);
  }, [paused]);

  const handleOpened = useCallback(
    (document: ReelDocument) => {
      setOpened(true);
      onOpened(document);
      if (part !== undefined) onPlace?.(part, 'on');
    },
    [onOpened, onPlace, part],
  );
  const handleFinished = useCallback(() => {
    if (part !== undefined) onPlace?.(part, 'finished');
  }, [onPlace, part]);
  const own = useMemo(
    () => ({ controlsRef, draw: (now: ReelPlaybackView) => <Tells playback={now} to={setPlayback} /> }),
    [controlsRef],
  );

  const putAway = () => setAway(true);
  const flick = useFlickAway(putAway);
  const picture = pictureSize(useWindowDimensions().height);
  const updated = episode.state === 'corrected';
  const [bar, setBar] = useState(BAR);
  const [foot, setFoot] = useState(0);
  const fold = usePlayerFold({ folded, away, picture, failed, bar, foot: failed || updated ? foot : 0 });
  const muted = playback?.muted === true;
  return (
    <Animated.View style={fold.room}>
      <SlideIn from="top" distance={36} show={!away} onGone={onClose}>
        <Moved.View style={[{ marginHorizontal: sides }, flick.follow]}>
          <Animated.View
            ref={region}
            tabIndex={-1}
            role="region"
            aria-label={`Player: ${partTitle(episode)}`}
            style={[
              styles.player,
              { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge },
              glassBlur(),
              fold.card,
            ]}
            testID="thread-player"
          >
            <PlayerBar
              {...flick.handlers}
              episode={episode}
              playback={playback}
              state={state}
              folded={folded}
              onFold={() => {
                if (!flick.justFlicked()) setFolded(!folded);
              }}
              onToggle={() => {
                if (state !== 'opening') controlsRef.current?.toggle();
              }}
              onAway={putAway}
              onHeight={setBar}
            />
            {failed ? (
              <Foot accessible role="alert" style={styles.failed} onHeight={setFoot}>
                <Text variant="notice" color={theme.bar.text} align="center">
                  This Reel isn’t available. Check your connection, then try again.
                </Text>
              </Foot>
            ) : (
              // One place for the picture, open and folded: it is one viewing that never starts over.
              <Animated.View
                style={[styles.picture, fold.picture]}
                pointerEvents={folded ? 'none' : 'auto'}
                testID="player-picture"
              >
                <ReelEncounter
                  scope={scope}
                  assetId={assetId}
                  title={episode.title}
                  active={!paused && !away}
                  startNow
                  small={folded}
                  own={own}
                  positionRef={positionRef}
                  onOpened={handleOpened}
                  onFailed={() => setFailed(true)}
                  onFinished={part === undefined ? undefined : handleFinished}
                />
              </Animated.View>
            )}
            {folded || failed ? null : (
              <>
                <Animated.View style={[styles.tools, fold.left]}>
                  <PlayerTool icon="rewind" label="Back 10s" onPress={() => controlsRef.current?.seekBy(-10)} />
                  {opened ? (
                    <PlayerTool
                      icon="shareMoment"
                      label="Share a moment"
                      onPress={onShareMoment}
                      testID="share-a-moment"
                    />
                  ) : null}
                </Animated.View>
                <Animated.View style={[styles.tools, fold.right]}>
                  <PlayerTool
                    icon={muted ? 'volumeOff' : 'volume'}
                    label={muted ? 'Sound on' : 'Sound off'}
                    onPress={() => playback?.toggleMuted()}
                  />
                  <PlayerTool
                    icon="fullScreen"
                    label="Full screen"
                    href={`/reel/${assetId}`}
                    onPress={() => router.push(`/reel/${assetId}`)}
                  />
                </Animated.View>
                {updated ? (
                  <Foot style={styles.note} onHeight={setFoot}>
                    <Text variant="meta" color={theme.bar.text} align="center">
                      Updated. You will see the current version.
                    </Text>
                  </Foot>
                ) : null}
              </>
            )}
          </Animated.View>
        </Moved.View>
      </SlideIn>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // It cuts nothing off: the picture always fits in it, and a browser stops a Reel that is cut off for even a frame.
  player: { borderRadius: 20, borderWidth: borderWidth.hairline },
  picture: { position: 'absolute', overflow: 'hidden' },
  tools: { position: 'absolute', gap: TOOL.gap },
  note: { position: 'absolute', left: spacing[3], right: spacing[3], bottom: spacing['1.5'] },
  failed: { marginHorizontal: spacing[4] },
});
