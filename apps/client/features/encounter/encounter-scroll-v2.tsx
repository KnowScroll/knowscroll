import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { AccountScope } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Button, useDisplay, type ReaderHandle } from '@knowscroll/ui';
import { coverBeside } from '../explore/offer-cover';
import { ScrollReaderSurface } from '../scroll/scroll-reader-surface';
import { isStory, positionIds, type OpenedScrollFolio } from '../scroll/scroll-session';
import { EVERY_READER, readerFor } from '../scroll/scroll-readers';
import { useTabBarAway } from '../shell/tab-bar-away';
import { continuationIntent } from './continuation-intent';
import { readerContinuations } from './continuation-moves';
import type { EncounterEntry } from './encounter-history';
import { useEncounterMetrics } from './encounter-metrics';
import { EncounterNotices } from './encounter-notices';
import { encounterOrigin } from './encounter-origin';
import { EncounterOriginChip } from './encounter-origin-chip';
import type { EncounterSession, EncounterState } from './encounter-session';
import { EncounterFormatSwitch } from './encounter-top-bar';
import { arrivalToSay, markArrivalSaid } from './part-arrival';

export type ScrollV2Entry = Extract<EncounterEntry, { kind: 'scroll' }> & { readonly scroll: OpenedScrollFolio };

/** Whether a v2 reader draws a Scroll entry (`readerFor`). The entry itself is kept: the session tracks entries by identity. */
export function isScrollV2Entry(entry: Extract<EncounterEntry, { kind: 'scroll' }>): entry is ScrollV2Entry {
  const drawn = readerFor(entry.scroll, EVERY_READER);
  return drawn !== undefined && drawn.reader !== 'article';
}

/**
 * A v2 to v4 Scroll in the Explore encounter (V3 A1, G1 to G3): Folio's essay in place of the article
 * (D-425). Vertical reading never navigates; the Part moves and Next are the same navigation the
 * Reel's edge tabs and the end card of a v1 Scroll make, through the same session, so a continuation
 * is only ever one the server admitted (the displayed link travels with the move).
 */
export function ScrollV2Encounter({
  scope,
  entry,
  state,
  session,
  foreground,
  back,
  hint,
}: {
  readonly scope: AccountScope;
  readonly entry: ScrollV2Entry;
  readonly state: EncounterState;
  readonly session: EncounterSession;
  readonly foreground: boolean;
  readonly back: () => void;
  readonly hint: ReactNode;
}) {
  const router = useRouter();
  const { breakpoint } = useDisplay();
  const narrow = breakpoint === 'compact' || breakpoint === 'phone';
  const metrics = useEncounterMetrics();
  // A story is read on the whole phone. Back is on its own row.
  useTabBarAway(foreground && isStory(entry.scroll));
  const reader = useRef<ReaderHandle>(null);
  const playable = foreground && !state.overlay && state.phase === 'active';
  const origin = encounterOrigin(state.trail, entry, session.regionOriginOf(entry));
  const moves = readerContinuations(entry.context.continuations, (state, direction) =>
    session.navigate(continuationIntent(state, direction)),
  );
  const series = entry.context.series;
  const after = isStory(entry.scroll) ? session.coverAfter(entry) : undefined;
  const offerAfter = after?.hand.offers[after.index];
  const reel = entry.context.variants.find((variant) => variant.kind === 'reel');
  const switchToReel = () =>
    reel?.status === 'ready' ? session.navigate({ mode: 'variant', to: 'reel' }) : session.openRequest('reel');
  // "Part 2 · your place in Part 1 is kept" is for the step forward, once: not for a Back or an Undo that returns here.
  const [arrival] = useState(() => arrivalToSay(state.trail, entry));
  useEffect(() => {
    markArrivalSaid(entry);
  }, [entry]);
  useLayoutEffect(() => {
    if (!playable) return;
    session.bindSurface(entry, {
      capture: () => {
        const stop = reader.current?.capture();
        if (stop === undefined) return undefined;
        const value = {
          assetId: entry.offer.assetId,
          revision: entry.offer.assetRevision,
          blockId: stop.stopId,
          offsetWithinBlock: 0,
        };
        return { kind: 'scroll', value };
      },
      pause: () => undefined,
    });
    session.mount(entry);
    return () => session.park(entry);
  }, [entry, session, playable]);
  return (
    <View style={styles.page}>
      <ScrollReaderSurface
        scroll={entry.scroll}
        observer={entry.recorder.observer}
        paused={!playable}
        fromCover={entry.fromCover !== undefined && !entry.restored && !entry.started}
        initialStopId={entry.position?.kind === 'scroll' ? entry.position.value.blockId : undefined}
        handleRef={reader}
        arrival={arrival}
        partLabel={series === undefined ? undefined : `Part ${String(series.part)} of ${String(series.total)}`}
        moves={{
          universe: () => router.navigate('/universe'),
          save: {
            saved: entry.context.actions.saved,
            busy: state.actionPending === true,
            onPress: () => {
              if (state.actionPending || state.actionFailed) return;
              session.act(entry.context.actions.saved ? 'unsave' : 'save');
            },
          },
          // Like the whole Scroll (D-429): private, no count, "more like this" to the feed, as on a Reel.
          like: {
            liked: entry.context.actions.liked,
            busy: state.actionPending === true,
            onPress: () => {
              if (state.actionPending || state.actionFailed) return;
              session.act(entry.context.actions.liked ? 'unlike' : 'like');
            },
          },
          // The whole Scroll: the dock's Share where the stop on screen cannot be a moment, and the ••• sheet's button.
          shareScroll: () => session.openShare(),
          nextTopic: () => session.navigate({ mode: 'vertical', direction: 'next' }),
          nextCover: after &&
            offerAfter && {
              title: offerAfter.metadata.title,
              picture: 'picture' in offerAfter.cover ? offerAfter.cover.picture : undefined,
              beside: coverBeside({ ...after, scope, session, height: metrics.window.height }),
              onPress: () => session.goToCoverAfter(entry),
            },
          ...moves,
          // The question is anchored to the stop (the beat, for a v3 Scroll) on screen, or the last one at the end of the Scroll.
          ask: () => {
            const stopId = reader.current?.capture()?.stopId ?? positionIds(entry.scroll).at(-1);
            if (stopId === undefined) session.openRequest();
            else session.openRequest('ask', { stopId });
          },
          // "Make it a full Scroll" under a Quick answer opens Ask from here at the stop, with the selected words as
          // the first draft of the question the person may change (D-244, D-253).
          makeScroll: (stopId: string, passage: string, question?: string) => {
            session.openRequest('ask', { stopId });
            session.requests.edit({
              about: true,
              text: (question ?? `Tell me more about “${passage}”`).slice(0, 280),
            });
          },
          formatSwitch: <EncounterFormatSwitch entry={entry} session={session} showIcons={!narrow} terse={narrow} />,
          format: switchToReel,
          done: back,
          backLabel: origin && `${origin.from}. ${origin.backLabel}`,
        }}
        moreBody={(close) => (
          <View style={styles.more}>
            <Button
              label="Share this Scroll"
              icon="share"
              onPress={() => {
                close();
                session.openShare();
              }}
            />
            <Button
              label="Your path and more options"
              onPress={() => {
                close();
                session.setOverlay(true);
              }}
            />
          </View>
        )}
        headerNote={
          origin === undefined ? null : (
            <View style={styles.origin}>
              <EncounterOriginChip origin={origin} onBack={back} />
            </View>
          )
        }
        topInset={metrics.top}
        bottomInset={metrics.bottom}
      />
      <View
        style={[
          styles.notices,
          isStory(entry.scroll) ? { top: metrics.top + spacing[12] } : null,
          { left: metrics.side, right: metrics.side },
        ]}
        pointerEvents="box-none"
      >
        <EncounterNotices entry={entry} state={state} session={session} />
      </View>
      {/* A story says by itself that the page goes on, so no note is laid over it. */}
      {hint === null || isStory(entry.scroll) ? null : (
        <View style={[styles.hint, { bottom: metrics.bottom + 72 }]}>{hint}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, backgroundColor: content.paper },
  more: { gap: spacing[3], alignItems: 'flex-start' },
  origin: { alignItems: 'flex-start', paddingHorizontal: spacing[5], paddingBottom: spacing[2] },
  notices: { position: 'absolute', top: spacing[2] },
  hint: { position: 'absolute', left: spacing[4], right: spacing[4] },
});
