import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import {
  ReelProgress,
  Tag,
  Text,
  type ReelControls,
  type ReelPlaybackView,
  type ReelPositionHandle,
} from '@knowscroll/ui';
import { useDevicePreferences } from '../../providers/device-preferences';
import { ActivatedReelView } from '../reel/activated-reel-view';
import { useReelPageStage } from '../reel/reel-page';
import { EDGE_TAB_WIDTH, ReelPartTabs, roomForTabs } from '../reel/reel-part-tabs';
import { ReelStage } from '../reel/reel-stage';
import { ReelSwipe } from '../reel/reel-swipe';
import { continuationIntent, reelContinuations } from './continuation-intent';
import { EncounterRail } from './encounter-actions';
import { retainReelMuted, type EncounterEntry } from './encounter-history';
import { useEncounterMetrics } from './encounter-metrics';
import { EncounterNotices } from './encounter-notices';
import { encounterOrigin } from './encounter-origin';
import { EncounterOriginChip } from './encounter-origin-chip';
import type { EncounterSession, EncounterState } from './encounter-session';
import { EncounterTopBar } from './encounter-top-bar';
import { moveFromReel } from './reel-moves';

type ReelEntry = Extract<EncounterEntry, { kind: 'reel' }>;

/** What the action rail takes from the right edge, so notes drawn over the Reel stay out of its way. */
const RAIL_CLEARANCE = 64;

/**
 * Everything drawn over the video except the stage itself (E01). In a `framed` Reel (D01) the top
 * controls, the action rail and the continuation tabs sit around the card, in the desktop shell,
 * so only the notices, the title and the progress row stay over the video.
 */
function ReelChrome({
  entry,
  state,
  session,
  playback,
  back,
  hint,
  framed,
}: {
  readonly entry: ReelEntry;
  readonly state: EncounterState;
  readonly session: EncounterSession;
  readonly playback: ReelPlaybackView;
  readonly back: () => void;
  readonly hint: ReactNode;
  readonly framed: boolean;
}) {
  const metrics = useEncounterMetrics();
  const idle = state.phase !== 'active';
  const origin = encounterOrigin(state.trail, entry, session.regionOriginOf(entry));
  const progressBottom = metrics.bottom + spacing[2];
  const titleBottom = progressBottom + 44 + spacing[3];
  const continuations = reelContinuations(entry.context.continuations);
  // The tab of the Part before stands at the left edge, beside the title. On a short screen it reaches down beside the progress row too.
  const tabBefore = framed ? 0 : roomForTabs(continuations).start;
  return (
    <>
      <View
        // Names the window size this chrome was laid out for: a resize reaches the chrome in a later
        // React commit than the stage's own CSS reflow, and the e2e waits for this to match.
        testID={`reel-chrome-${String(metrics.window.width)}x${String(metrics.window.height)}`}
        style={[styles.top, { top: metrics.top, left: metrics.side, right: metrics.side }]}
        pointerEvents="box-none"
      >
        {framed ? null : <EncounterTopBar entry={entry} session={session} />}
        {framed || origin === undefined ? null : <EncounterOriginChip origin={origin} onBack={back} />}
        <View style={styles.notices} pointerEvents="box-none">
          <EncounterNotices entry={entry} state={state} session={session} />
        </View>
      </View>
      {framed ? null : (
        <>
          <View
            style={[styles.rail, { top: metrics.top + (metrics.short ? 56 : 160), right: spacing[3] }]}
            pointerEvents="box-none"
          >
            <EncounterRail entry={entry} state={state} session={session} dense={metrics.short} />
          </View>
          <ReelPartTabs
            continuations={continuations}
            disabled={idle}
            // On a short screen the tabs sit beside the progress row, below the compact rail; otherwise beside the title.
            bottom={metrics.short ? progressBottom : metrics.bottom + 52 + spacing[4]}
            onGo={(target, direction) => session.navigate(continuationIntent(target, direction))}
          />
        </>
      )}
      <View
        testID="encounter-reel-caption"
        style={[
          styles.title,
          {
            bottom: titleBottom,
            left: spacing[5] + tabBefore,
            right: spacing[5] + (framed ? 0 : EDGE_TAB_WIDTH),
          },
        ]}
        pointerEvents="none"
      >
        {entry.context.series ? <Tag label={`Part ${String(entry.context.series.part)}`} variant="part" /> : null}
        {entry.document.fixture && !framed ? <Tag label="Fixture video" variant="onDark" /> : null}
        <Text variant="heading" heading={2} color={content.paper} style={styles.titleText}>
          {entry.document.title}
        </Text>
      </View>
      <View
        style={[
          styles.progress,
          {
            bottom: progressBottom,
            left: spacing[5] + (metrics.short ? tabBefore : 0),
            right: framed ? spacing[5] : metrics.short ? spacing[3] + EDGE_TAB_WIDTH : spacing[3],
          },
        ]}
        pointerEvents="box-none"
      >
        <ReelProgress
          positionMs={playback.positionMs}
          durationMs={playback.durationMs}
          muted={playback.muted}
          onToggleMuted={playback.toggleMuted}
        />
      </View>
      {hint === null ? null : (
        // The hint keeps clear of the action rail, so on a 320 px phone it never covers Like, Save, Share or Ask (V01).
        <View style={[styles.hint, { bottom: metrics.bottom + spacing[4], right: spacing[4] + RAIL_CLEARANCE }]}>
          {hint}
        </View>
      )}
    </>
  );
}

/**
 * A Reel as drawn in E01: the video fills the screen and the chrome sits over it. Swipe up is the
 * next subject, down the one before, sideways continues the idea, a tap pauses; every one of those also has a control.
 */
export function ReelEncounter({
  scope,
  entry,
  state,
  session,
  foreground,
  back,
  hint,
  framed = false,
}: {
  readonly scope: AccountScope;
  readonly entry: ReelEntry;
  readonly state: EncounterState;
  readonly session: EncounterSession;
  readonly foreground: boolean;
  readonly back: () => void;
  readonly hint: ReactNode;
  /** The desktop card (D01): the shell draws the top controls, actions and tabs around the video. */
  readonly framed?: boolean;
}) {
  const reelPosition = useRef<ReelPositionHandle>(null);
  const reelControls = useRef<ReelControls>(null);
  const { preferences } = useDevicePreferences();
  const retainedGrant = useMemo(() => session.mediaGrant(entry), [entry, session]);
  const onMenu = useCallback(() => session.openFeedback('menu'), [session]);
  const playable = foreground && !state.overlay && state.phase === 'active';
  const pause = useCallback(() => reelPosition.current?.pause(), []);
  const visibility = useReelPageStage(scope, playable, pause);
  const renderStage = useCallback(
    (stage: ReactNode) => (
      <View ref={visibility.ref} onLayout={visibility.onLayout} style={styles.fill}>
        <ReelStage onToggle={() => reelControls.current?.toggle()} onMenu={onMenu}>
          {stage}
        </ReelStage>
      </View>
    ),
    [onMenu, visibility.ref, visibility.onLayout],
  );
  const onMutedChange = useCallback(
    (muted: boolean) => {
      retainReelMuted(scope, entry, muted);
    },
    [scope, entry],
  );
  useLayoutEffect(() => {
    if (!playable) return;
    session.bindSurface(entry, {
      capture: () => {
        const value = reelPosition.current?.capture();
        return value ? { kind: 'reel', ...value } : undefined;
      },
      pause: () => reelPosition.current?.pause(),
    });
    // Parent layout setup re-arms the retained recorder before child activity passive setup.
    session.mount(entry);
    return () => session.park(entry);
  }, [entry, session, playable]);
  const cover = session.coverBefore(entry);
  const before = cover ? cover.hand.offers[cover.index] : state.trail.at(-2)?.offer;
  return (
    <ReelSwipe
      itemKey={entry.exposureId}
      before={session.canBack() ? 'topic-before' : undefined}
      // From a planet, Back goes to the planet, and only its word is right.
      titleBefore={session.regionOriginOf(entry) === undefined ? before?.metadata.title : undefined}
      continuations={reelContinuations(entry.context.continuations)}
      enabled={playable}
      leans={hint === null}
      onMove={(move) => moveFromReel(session, entry, move)}
    >
      <ActivatedReelView
        scope={scope}
        exposureId={entry.exposureId}
        document={entry.document}
        recorder={entry.recorder}
        active={playable && visibility.visible}
        retainedGrant={retainedGrant}
        renderStage={renderStage}
        positionRef={reelPosition}
        controls={{ controlsRef: reelControls }}
        initialPositionMs={entry.position?.kind === 'reel' ? entry.position.positionMs : entry.restored ? 0 : undefined}
        initialPlaying={entry.resumePlaying === true}
        initialMuted={
          entry.muted ?? (entry.position?.kind === 'reel' && entry.position.muted ? true : !preferences.reelSound)
        }
        onMutedChange={onMutedChange}
      >
        {(playback) => (
          <ReelChrome
            entry={entry}
            state={state}
            session={session}
            playback={playback}
            back={back}
            hint={hint}
            framed={framed}
          />
        )}
      </ActivatedReelView>
    </ReelSwipe>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  top: { position: 'absolute', gap: spacing[2] },
  notices: { alignSelf: 'stretch' },
  rail: { position: 'absolute' },
  title: { position: 'absolute', gap: spacing[2] },
  titleText: { textShadowColor: 'rgba(17,17,17,0.45)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
  progress: { position: 'absolute' },
  hint: { position: 'absolute', left: spacing[4], right: spacing[4] },
});
