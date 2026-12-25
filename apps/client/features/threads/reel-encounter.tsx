import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject,
  type ReactNode,
} from 'react';
import { useIsFocused } from 'expo-router';
import { AppState, StyleSheet, View } from 'react-native';
import {
  createReelRecorder,
  freezeRecordingCommand,
  recordingCommandFields,
  type AccountScope,
  type ReelRecorder,
} from '@knowscroll/client-core';
import { DirectActivateExposureResponseSchema, type ReelDocument } from '@knowscroll/contracts';
import { content, radius, spacing } from '@knowscroll/design-tokens';
import {
  Button,
  IconButton,
  printedSurface,
  type ReelControls,
  type ReelPlaybackView,
  type ReelPositionHandle,
  Skeleton,
  Spinner,
  StateBlock,
  Text,
} from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDevicePreferences } from '../../providers/device-preferences';
import { SCROLL_CAPABILITIES } from '../scroll/capabilities';
import { ActivatedReelView } from '../reel/activated-reel-view';

/** An opened and activated Reel: the lineage every observation of this viewing carries. */
export interface ReelExposure {
  readonly exposureId: string;
  readonly document: ReelDocument;
  readonly recorder: ReelRecorder;
}

export type ReelExposureState =
  | { readonly status: 'idle' }
  | { readonly status: 'opening' }
  | { readonly status: 'ready'; readonly exposure: ReelExposure }
  | { readonly status: 'unavailable' };

/**
 * Opens a Reel only when `start` is called, so a thread or a snippet that merely shows a Reel never
 * creates an exposure, and an episode only counts as visited once the person chose to play it. The
 * steps are the Reel screen's (open, media grant, activate) with the commands kept per intent, so a
 * retry after a failure never opens a second exposure. The recorder ends with the component.
 */
export function useReelExposure(scope: AccountScope, assetId: string) {
  const [state, setState] = useState<ReelExposureState>({ status: 'idle' });
  const commands = useRef({ open: newCommandId(), activate: newCommandId() });
  const activation = useRef<{ commandId: string; exposureId: string; recordingGeneration?: number } | undefined>(
    undefined,
  );
  const running = useRef(false);
  const mounted = useRef(true);
  const recorder = useRef<ReelRecorder | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recorder.current?.end();
    };
  }, []);

  const start = useCallback(() => {
    if (running.current || state.status === 'ready') return;
    running.current = true;
    setState({ status: 'opening' });
    void (async () => {
      try {
        const opened = await scope.api.experience.openExposure({
          commandId: commands.current.open,
          target: { kind: 'reel', assetId },
          origin: { kind: 'direct' },
          capabilities: SCROLL_CAPABILITIES,
        });
        if (opened.status !== undefined || opened.kind !== 'reel') throw new Error('unexpected_reel_open_result');
        const grant = await scope.api.media.grant({ exposureId: opened.exposureId });
        activation.current ??= freezeRecordingCommand({
          ...(await recordingCommandFields(scope)),
          commandId: commands.current.activate,
          exposureId: opened.exposureId,
        });
        const activated = DirectActivateExposureResponseSchema.parse(
          await scope.api.experience.activateExposure(activation.current),
        );
        if (activated.exposureId !== opened.exposureId) throw new Error('activation_lineage');
        if (!mounted.current || !scope.active) return;
        const made = createReelRecorder({
          exposure: {
            exposureId: opened.exposureId,
            assetId: grant.document.assetId,
            assetRevision: grant.document.revision,
            ...(activation.current.recordingGeneration === undefined
              ? {}
              : { recordingGeneration: activation.current.recordingGeneration }),
            recordingSessionId: activation.current.commandId,
          },
          durationMs: grant.document.durationMs,
          scope,
          newId: newCommandId,
        });
        recorder.current = made;
        setState({
          status: 'ready',
          exposure: { exposureId: opened.exposureId, document: grant.document, recorder: made },
        });
      } catch {
        if (mounted.current && scope.active) setState({ status: 'unavailable' });
      } finally {
        running.current = false;
      }
    })();
  }, [scope, assetId, state.status]);

  return { state, start };
}

/** The player's height when the screen does not say. */
const DEFAULT_STAGE_HEIGHT = 320;

/** Playing this close to the end counts as having finished the Reel. */
export const FINISHED_MARGIN_MS = 1_000;

/**
 * A screen that draws the controls itself: the handle it plays and pauses with, and what it draws over the picture. The
 * picture then fills the place that the screen gives it.
 */
export interface OwnReelControls {
  readonly controlsRef: RefObject<ReelControls | null>;
  readonly draw: (playback: ReelPlaybackView) => ReactNode;
}

export interface ReelMoment {
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * A Reel in a thread or a snippet viewer: a poster with Play until the person plays it, then the
 * player. With a `moment` it starts at the moment's start and pauses at its end, then offers Replay
 * (and whatever `afterEnd` adds). `active` false (the thread's player is folded, a sheet is open) or
 * another screen in front of this one pauses it. Actual playback is an ordinary encounter of the original Reel; showing the poster is not.
 */
export function ReelEncounter({
  scope,
  assetId,
  title,
  summary,
  moment,
  active,
  startNow = false,
  positionRef,
  onOpened,
  onFailed,
  onFinished,
  stageMaxHeight,
  own,
  small = false,
  afterEnd,
}: {
  readonly scope: AccountScope;
  readonly assetId: string;
  readonly title: string;
  readonly summary?: string | undefined;
  readonly moment?: ReelMoment | undefined;
  readonly active: boolean;
  /** The person has already pressed Watch somewhere else: it opens and plays at once, without its poster. */
  readonly startNow?: boolean;
  readonly positionRef?: Ref<ReelPositionHandle> | undefined;
  /** Called once the Reel is open, with the revision and length actually playing. */
  readonly onOpened?: ((document: ReelDocument) => void) | undefined;
  /** Called when the Reel could not be opened. */
  readonly onFailed?: (() => void) | undefined;
  /**
   * Called once when playback reaches the last second of the Reel. A thread's player uses it to tell the
   * thread its member finished the part; it reads only this player's own playback and nothing is recorded.
   * Keep the function stable: a new one replaces the recorder handle the player holds.
   */
  readonly onFinished?: (() => void) | undefined;
  /** The height of the player, so a screen with more on it stays usable. The player fills what it is given. */
  readonly stageMaxHeight?: number | undefined;
  /** Without it the controls over the picture are this component's own. */
  readonly own?: OwnReelControls | undefined;
  /** See `ReelPlayer`. */
  readonly small?: boolean;
  readonly afterEnd?: ReactNode;
}) {
  const { state, start } = useReelExposure(scope, assetId);
  const startFirst = useEffectEvent(() => {
    if (startNow) start();
  });
  useEffect(() => startFirst(), []);
  // "Start Reels with sound" (Account > Accessibility & playback) applies to a Reel in a thread too.
  const { preferences } = useDevicePreferences();
  const [round, setRound] = useState(0);
  const [ended, setEnded] = useState(false);
  // The player's own visibility observer cannot tell that another screen now covers this one (on
  // native it always says visible), so route focus is fenced here, as the Reel screen does.
  const focused = useIsFocused();
  const playing = active && focused && !ended;
  const internalRef = useRef<ReelPositionHandle>(null);
  const ownControls = useRef<ReelControls>(null);
  const controlsRef = own?.controlsRef ?? ownControls;
  const handle = positionRef ?? internalRef;
  const exposure = state.status === 'ready' ? state.exposure : undefined;
  useEffect(() => {
    if (exposure !== undefined) onOpened?.(exposure.document);
  }, [exposure, onOpened]);
  const failed = useEffectEvent(() => onFailed?.());
  useEffect(() => {
    if (state.status === 'unavailable') failed();
  }, [state.status]);
  useEffect(() => {
    if (exposure === undefined) return undefined;
    const listener = AppState.addEventListener('change', (next) => {
      if (next !== 'active') exposure.recorder.discontinuity();
    });
    return () => listener.remove();
  }, [exposure]);
  useEffect(() => {
    if (!active || !focused) exposure?.recorder.discontinuity();
  }, [active, focused, exposure]);

  // The range ends where the sender chose. Setting `ended` makes the player inactive, which pauses it.
  // The end of the Reel itself is told once, to the thread's player when it asked.
  const [tellOnce] = useState(() => {
    let told = false;
    return (tell: () => void) => {
      if (told) return;
      told = true;
      tell();
    };
  });
  const watched = useMemo(() => {
    if (exposure === undefined || (moment === undefined && onFinished === undefined)) return exposure?.recorder;
    const recorder = exposure.recorder;
    const lastSecond = exposure.document.durationMs - FINISHED_MARGIN_MS;
    return {
      ...recorder,
      sample(next: Parameters<ReelRecorder['sample']>[0]) {
        recorder.sample(next);
        if (moment !== undefined && next.playing && next.positionMs >= moment.endMs) setEnded(true);
        if (onFinished !== undefined && next.playing && next.positionMs >= lastSecond) tellOnce(onFinished);
      },
    } satisfies ReelRecorder;
  }, [exposure, moment, onFinished, tellOnce]);

  if (state.status === 'unavailable')
    return <StateBlock title="This Reel isn't available" body="Check your connection, then try again." />;
  if (state.status === 'opening' && own !== undefined)
    return (
      <View role="status" aria-label="Opening the Reel" style={[styles.fills, styles.opening]}>
        {small ? null : <Spinner size={32} color={content.paper} />}
      </View>
    );
  if (state.status === 'opening') return <Skeleton rows={2} label="Opening the Reel" />;
  if (exposure === undefined || watched === undefined)
    return (
      // A Reel's poster is media: the same in both appearances (#666).
      <View style={styles.poster} {...printedSurface()}>
        <View style={styles.posterText}>
          <Text variant="ui" color={content.paper} numberOfLines={2}>
            {title}
          </Text>
          {summary === undefined || summary === '' ? null : (
            <Text variant="meta" color={content.paper} numberOfLines={2}>
              {summary}
            </Text>
          )}
        </View>
        <Button
          label={moment === undefined ? 'Watch' : 'Watch this moment'}
          icon="play"
          variant="continue"
          onPress={start}
        />
      </View>
    );
  return (
    <View style={own === undefined ? styles.player : styles.fills}>
      <View
        style={own === undefined ? [styles.stage, { height: stageMaxHeight ?? DEFAULT_STAGE_HEIGHT }] : styles.fills}
      >
        <ActivatedReelView
          key={round}
          scope={scope}
          exposureId={exposure.exposureId}
          document={exposure.document}
          recorder={watched}
          active={playing}
          positionRef={handle}
          initialPositionMs={moment?.startMs}
          initialMuted={!preferences.reelSound}
          initialPlaying={startNow}
          small={small}
          controls={{ tapToToggle: false, controlsRef }}
        >
          {(playback) =>
            own === undefined ? <CompactControls playback={playback} controls={controlsRef} /> : own.draw(playback)
          }
        </ActivatedReelView>
      </View>
      {ended ? (
        <View style={styles.ended}>
          <Button
            label="Replay"
            icon="retry"
            onPress={() => {
              setEnded(false);
              setRound((value) => value + 1);
            }}
          />
          {afterEnd}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The thread's own compact player controls (C04): back 10 seconds, play or pause, and sound, drawn
 * over the foot of the picture. The player itself has no buttons of its own here (`tapToToggle`
 * is off), so these are the only ones and each name is unique on the screen.
 */
function CompactControls({
  playback,
  controls,
}: {
  readonly playback: ReelPlaybackView;
  readonly controls: RefObject<ReelControls | null>;
}) {
  const label = playback.status === 'error' ? 'Retry' : playback.playing ? 'Pause' : 'Play';
  return (
    <View style={styles.controls} pointerEvents="box-none">
      <IconButton
        icon="rewind"
        label="Back 10s"
        variant="onMedia"
        size={44}
        onPress={() => controls.current?.seekBy(-10)}
      />
      <IconButton
        icon={playback.status === 'error' ? 'retry' : playback.playing ? 'pause' : 'play'}
        label={label}
        variant="onMedia"
        size={44}
        onPress={() => controls.current?.toggle()}
      />
      <IconButton
        icon={playback.muted ? 'volumeOff' : 'volume'}
        label={playback.muted ? 'Unmute' : 'Mute'}
        variant="onMedia"
        size={44}
        pressed={playback.muted}
        onPress={playback.toggleMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  poster: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radius.panel,
    backgroundColor: content.ink,
  },
  posterText: { flexGrow: 1, flexShrink: 1, flexBasis: 160, gap: spacing[1] },
  player: { gap: spacing[2] },
  /** A screen with its own controls also decides how big the picture is. */
  fills: { flex: 1, minHeight: 0, backgroundColor: content.ink },
  opening: { alignItems: 'center', justifyContent: 'center' },
  stage: { width: '100%', overflow: 'hidden', borderRadius: radius.card, backgroundColor: content.ink },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spacing[2],
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing[3],
  },
  ended: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
