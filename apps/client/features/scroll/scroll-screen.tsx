import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createScrollRecorder, type AccountScope } from '@knowscroll/client-core';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import {
  ActionStrip,
  Banner,
  Button,
  BottomSheet,
  ErrorState,
  FormatSwitch,
  IconButton,
  OfflineState,
  Skeleton,
  StateBlock,
  useDisplay,
  type ScrollPositionHandle,
  type ReaderHandle,
} from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useFormatSiblings } from '../encounter/use-format-siblings';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScope } from '../../providers/account-scope';
import { useMadeToOrder } from '../../providers/made-to-order';
import { useKeepSurface } from '../saved/use-keep-surface';
import { KeepWriteStatus } from '../saved/keep-detail';
import { RemovalNotice } from '../saved/removal-notice';
import { savedRemovalFor } from '../saved/saved-query';
import { ShareSheetBody } from '../sharing/share-sheet-body';
import { EvidencePanel } from '../diagnostics/evidence-panel';
import { combineObservers, createAnchorKeeper } from './anchor-keeper';
import { placeOfAnchor, type OpenedScroll, type OpenedScrollFolio } from './scroll-session';
import { RequestNotice } from '../encounter/encounter-notices';
import { EncounterOverlay } from '../encounter/encounter-overlay';
import { RequestPanel } from '../requests/request-panel';
import { ScrollReaderSurface } from './scroll-reader-surface';
import { forgetPartLeft, partLeftFor } from './part-left';
import { useAddressMoves } from './use-address-moves';
import { useDirectAsk } from './use-direct-ask';
import { EVERY_READER } from './scroll-readers';
import { useScrollSession } from './use-scroll-session';
import { ActivatedScrollView } from './activated-scroll-view';
import { readResume, writeResume } from '../encounter/encounter-history';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route value: Expo Router gives a string, or the list when the parameter repeats. */
function firstOf(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The back control and the room it takes above the article. */
function useBack() {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace('/explore');
  };
}

/** One quiet screen for every state that is not the article itself. */
function Frame({ children }: { readonly children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const back = useBack();
  return (
    <View role="main" style={[styles.ground, { paddingTop: insets.top + spacing[3] }]}>
      <View style={styles.bar}>
        <IconButton icon="back" label="Back" onPress={back} />
      </View>
      <View style={styles.state}>{children}</View>
    </View>
  );
}

type KeepState = ReturnType<typeof useKeepSurface>;

/** What to say when saving or the remembered place is not settled (the article's, and a v2 Scroll's outside its ••• sheet). */
function KeepStatus({ kept, capture }: { readonly kept: KeepState; readonly capture: () => unknown }) {
  return (
    <>
      {kept.state.save === 'unavailable' ? (
        <Banner kind="info" lead="Couldn't save yet." message="Earlier saves still need confirming." />
      ) : null}
      {kept.state.save === 'unknown' ? (
        <Banner
          kind="error"
          lead="Save wasn't confirmed."
          message="Retrying checks the same save."
          action={{
            label: 'Retry Save',
            onPress: () => {
              capture();
              void kept.surface.save();
            },
          }}
        />
      ) : null}
      {kept.state.place.write === 'unknown' || kept.state.place.write === 'conflict' ? (
        <KeepWriteStatus
          state={kept.state.place}
          refresh={kept.surface.refresh}
          retry={kept.surface.retry}
          resolve={kept.surface.resolveConflict}
        />
      ) : null}
    </>
  );
}

/** The article's Save, and what to say when saving or the remembered place is not settled. */
function KeepActions({
  kept,
  isKept,
  capture,
  degraded,
}: {
  readonly kept: KeepState;
  readonly isKept: boolean;
  readonly capture: () => unknown;
  readonly degraded: boolean;
}) {
  return (
    <View style={{ gap: spacing[3] }}>
      {degraded ? (
        <Banner kind="info" lead="Part of this Scroll needs an app update." message="It is shown here as text." />
      ) : null}
      <ActionStrip
        available={['save']}
        saved={isKept}
        saving={kept.state.save === 'sending'}
        onAction={() => {
          if (isKept) return;
          capture();
          void kept.surface.save();
        }}
      />
      <KeepStatus kept={kept} capture={capture} />
    </View>
  );
}

/**
 * The article of an opened Scroll, with its recorder. The recorder starts only now: the exposure was
 * activated before this mounted, so every observation has lineage. It reports through the scope's
 * durable outbox; when the screen unmounts (Back, sign-out, a scope change) it reports the final
 * time. The position the person reached is remembered by block and restored on return.
 */
function ReadyScroll({ scope, scroll }: { readonly scope: AccountScope; readonly scroll: OpenedScroll }) {
  const insets = useSafeAreaInsets();
  const back = useBack();
  const siblings = useFormatSiblings(scope, scroll.exposureId, 'scroll');
  const params = useLocalSearchParams<{ anchor?: string | string[] }>();
  useDocumentTitle(scroll.document.title);
  const [recorder] = useState(() =>
    createScrollRecorder({
      exposure: {
        exposureId: scroll.exposureId,
        assetId: scroll.assetId,
        assetRevision: scroll.assetRevision,
        ...(scroll.recordingGeneration === undefined ? {} : { recordingGeneration: scroll.recordingGeneration }),
        ...(scroll.recordingSessionId === undefined ? {} : { recordingSessionId: scroll.recordingSessionId }),
      },
      scope,
      newId: newCommandId,
    }),
  );
  // A Scroll that another screen covers (a Part, the Reel) is not being read: its time stops until it is back.
  const focused = useIsFocused();
  const positionRef = useRef<ScrollPositionHandle>(null);
  const target = useMemo(() => ({ assetId: scroll.assetId, assetRevision: scroll.assetRevision }), [scroll]);
  const capture = useCallback(() => {
    const value = positionRef.current?.capture();
    if (
      !value ||
      value.assetId !== scroll.assetId ||
      value.revision !== scroll.assetRevision ||
      !Number.isFinite(value.offsetWithinBlock) ||
      value.offsetWithinBlock < 0 ||
      !scroll.document.sections.some((section) => section.blocks.some((block) => block.id === value.blockId))
    )
      return undefined;
    writeResume(scope, scroll.assetId, scroll.assetRevision, { kind: 'scroll', value });
    return { kind: 'scroll' as const, blockId: value.blockId, offsetWithinBlock: value.offsetWithinBlock };
  }, [scope, scroll]);
  const kept = useKeepSurface(scope, target, scroll.exposureId, capture);
  const isKept =
    kept.state.place.snapshot?.status === 'available' || kept.state.place.snapshot?.status === 'saved_unavailable';
  const [resume] = useState(() => readResume(scope, scroll.assetId, scroll.assetRevision));
  useLayoutEffect(
    () => () => {
      const value = positionRef.current?.capture();
      if (value) writeResume(scope, scroll.assetId, scroll.assetRevision, { kind: 'scroll', value });
    },
    [scope, scroll],
  );
  // Re-arm before the article's passive mount/activity reports, including StrictMode setup.
  // Actual native layout and web intersection measurements arrive after the commit.
  useLayoutEffect(() => {
    recorder.start();
    return () => recorder.end();
  }, [recorder]);
  const keeper = useMemo(
    () =>
      createAnchorKeeper({
        assetId: scroll.assetId,
        revision: scroll.assetRevision,
        order: scroll.document.sections.flatMap((section) => section.blocks.map((block) => block.id)),
        storage: scope.storage,
      }),
    [scope, scroll],
  );
  useLayoutEffect(() => {
    keeper.start();
    // Parent cleanup runs before the article cleanup: closing recorder intervals must not move resume.
    return () => keeper.stop();
  }, [keeper]);
  const observer = useMemo(() => combineObservers(recorder.observer, keeper.observer), [recorder, keeper]);
  // A deep link names the block (`?anchor=<blockId>`); otherwise the person's own last position.
  const [anchorBlockId] = useState(
    () => firstOf(params.anchor) ?? (resume?.kind === 'scroll' ? undefined : keeper.restore()),
  );
  return (
    <View style={styles.article}>
      <View style={[styles.top, { paddingTop: insets.top + spacing[3] }]}>
        <IconButton icon="back" label="Back" onPress={back} />
        <View style={styles.spacer} />
        <FormatSwitch selected="scroll" availability={siblings.availability} showIcons onSelect={siblings.select} />
      </View>
      <ActivatedScrollView
        scope={scope}
        scroll={scroll}
        key={`${scroll.assetId}:${String(scroll.assetRevision)}:${anchorBlockId ?? ''}`}
        observer={observer}
        paused={!focused}
        positionRef={positionRef}
        initialPosition={firstOf(params.anchor) === undefined && resume?.kind === 'scroll' ? resume.value : undefined}
        onPositionChange={(value) =>
          writeResume(scope, scroll.assetId, scroll.assetRevision, { kind: 'scroll', value })
        }
        {...(anchorBlockId === undefined ? {} : { anchorBlockId })}
        topInset={spacing[3]}
        bottomInset={spacing[24] + insets.bottom}
        readingBottomInset={insets.bottom}
        afterHeader={
          <KeepActions kept={kept} isKept={isKept} capture={capture} degraded={scroll.degradedEssential.length > 0} />
        }
      />
      <EvidencePanel scope={scope} exposureId={scroll.exposureId} />
    </View>
  );
}

/**
 * A v2 or v3 Scroll on its own address: Folio's essay with the same recorder and the same remembered place
 * as the article, by stop (a stop id is the position's block id) or by beat for a v3 Scroll. Ask from here
 * anchors to the stop on screen, or the beat. The Parts are the ones the server
 * admitted for this Scroll, opened by address (D-184). Ask from
 * here is the same as in Explore (D1): there is no encounter, so its source is this Scroll's own
 * exposure. Next ↑ goes to Explore for a new topic.
 */
function ReadyScrollFolio({ scope, scroll }: { readonly scope: AccountScope; readonly scroll: OpenedScrollFolio }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const back = useBack();
  const siblings = useFormatSiblings(scope, scroll.exposureId, 'scroll');
  const params = useLocalSearchParams<{ anchor?: string | string[] }>();
  const { breakpoint } = useDisplay();
  const narrow = breakpoint === 'compact' || breakpoint === 'phone';
  useDocumentTitle(scroll.document.title);
  const [recorder] = useState(() =>
    createScrollRecorder({
      exposure: {
        exposureId: scroll.exposureId,
        assetId: scroll.assetId,
        assetRevision: scroll.assetRevision,
        ...(scroll.recordingGeneration === undefined ? {} : { recordingGeneration: scroll.recordingGeneration }),
        ...(scroll.recordingSessionId === undefined ? {} : { recordingSessionId: scroll.recordingSessionId }),
      },
      scope,
      newId: newCommandId,
    }),
  );
  // A Scroll that another screen covers (a Part, the Reel) is not being read: its time stops until it is back.
  const focused = useIsFocused();
  const reader = useRef<ReaderHandle>(null);
  const target = useMemo(() => ({ assetId: scroll.assetId, assetRevision: scroll.assetRevision }), [scroll]);
  const remember = useCallback(
    (stopId: string) => {
      const value = { assetId: scroll.assetId, revision: scroll.assetRevision, blockId: stopId, offsetWithinBlock: 0 };
      writeResume(scope, scroll.assetId, scroll.assetRevision, { kind: 'scroll', value });
      return { kind: 'scroll' as const, blockId: stopId, offsetWithinBlock: 0 };
    },
    [scope, scroll],
  );
  const capture = useCallback(() => {
    const stop = reader.current?.capture();
    return stop === undefined ? undefined : remember(stop.stopId);
  }, [remember]);
  const kept = useKeepSurface(scope, target, scroll.exposureId, capture);
  const snapshot = kept.state.place.snapshot;
  const isKept = snapshot?.status === 'available' || snapshot?.status === 'saved_unavailable';
  // Taking a Scroll out of Saved is the Keep removal the Saved list, the Reel and Explore use: five seconds with Undo.
  const removal = useMemo(() => savedRemovalFor(scope, newCommandId), [scope]);
  const removalState = useSyncExternalStore(removal.subscribe, removal.getState, removal.getState);
  const removalHere = 'item' in removalState && removalState.item.assetId === scroll.assetId ? removalState : undefined;
  useEffect(() => {
    if (removalHere?.status === 'confirmed') kept.surface.refresh();
  }, [removalHere?.status, kept.surface]);
  const [resume] = useState(() => readResume(scope, scroll.assetId, scroll.assetRevision));
  const [sharing, setSharing] = useState(false);
  const currentStop = useCallback(() => reader.current?.capture()?.stopId, []);
  const ask = useDirectAsk(scope, scroll, currentStop);
  // The Ask sheet is a way into a Scroll made to order: it is drawn only while the API says those are on (D-436).
  const madeToOrder = useMadeToOrder();
  useLayoutEffect(() => {
    recorder.start();
    return () => recorder.end();
  }, [recorder]);
  const anchor = firstOf(params.anchor);
  const anchored = anchor === undefined ? undefined : placeOfAnchor(scroll, anchor);
  const resumed = resume?.kind === 'scroll' ? resume.value.blockId : undefined;
  const initialStopId = anchor === undefined ? resumed : anchored;
  const moves = useAddressMoves(scope, scroll.exposureId);
  // The count is the server's; the Scroll's own Part number stands in until the context arrives.
  const ownPart = scroll.document.series?.part;
  const partLabel = moves.partLabel ?? (ownPart === undefined ? undefined : `Part ${String(ownPart)}`);
  // The step forward that opened this Scroll, read once the context says which Part of which series this is, then forgotten.
  const { part: countedPart, seriesId } = moves;
  const left = useMemo(
    () =>
      countedPart === undefined || seriesId === undefined
        ? undefined
        : partLeftFor(scope, scroll.assetId, { part: countedPart, seriesId }),
    [scope, scroll.assetId, countedPart, seriesId],
  );
  useEffect(() => {
    if (left !== undefined) forgetPartLeft(scope, scroll.assetId);
  }, [left, scope, scroll.assetId]);
  const nowPart = moves.part ?? ownPart;
  const arrival =
    nowPart !== undefined && left !== undefined && left < nowPart
      ? { part: `Part ${String(nowPart)}`, from: `Part ${String(left)}` }
      : undefined;
  return (
    <>
      <ScrollReaderSurface
        scroll={scroll}
        observer={recorder.observer}
        paused={!focused || sharing || ask.open}
        initialStopId={initialStopId}
        placeGone={anchor !== undefined && anchored === undefined}
        handleRef={reader}
        onStopChange={(stopId) => {
          if (stopId !== undefined) remember(stopId);
        }}
        partLabel={partLabel}
        arrival={arrival}
        moves={{
          universe: () => router.navigate('/universe'),
          save: {
            saved: isKept,
            busy:
              kept.state.save === 'sending' || removalHere?.status === 'preparing' || removalHere?.status === 'sending',
            onPress: () => {
              // A pressed Save takes the Scroll out of Saved, with the same Undo as everywhere else.
              if (isKept && kept.state.save !== 'unknown') {
                void removal.prepare({
                  assetId: scroll.assetId,
                  assetRevision: scroll.assetRevision,
                  savedEntryId: snapshot?.entry.savedEntryId,
                });
                return;
              }
              capture();
              void kept.surface.save();
            },
          },
          shareScroll: () => setSharing(true),
          nextTopic: () => router.navigate('/explore'),
          nextPart: moves.nextPart,
          previousPart: moves.previousPart,
          previous: moves.previous,
          formatSwitch: (
            <FormatSwitch
              selected="scroll"
              availability={siblings.availability}
              showIcons={!narrow}
              terse={narrow}
              onSelect={siblings.select}
            />
          ),
          format: () => siblings.select('reel'),
          ask: ask.openAsk,
          makeScroll: ask.openAbout,
          back,
          done: back,
        }}
        moreBody={(close) => (
          <Button
            label="Share this Scroll"
            icon="share"
            onPress={() => {
              close();
              setSharing(true);
            }}
          />
        )}
        topInset={insets.top + spacing[3]}
        bottomInset={insets.bottom}
      />
      <BottomSheet visible={sharing} title="Share" onClose={() => setSharing(false)}>
        <ShareSheetBody target={target} title={scroll.document.title} kind="scroll" onClose={() => setSharing(false)} />
      </BottomSheet>
      <View style={[styles.askNotices, { top: insets.top + spacing[3] + 72 }]} pointerEvents="box-none">
        <View style={styles.askNoticeColumn} pointerEvents="box-none">
          <KeepStatus kept={kept} capture={capture} />
          <RemovalNotice removal={removalHere} undo={() => removal.undo()} retry={() => removal.retry()} />
          <RequestNotice
            requests={ask.session}
            exposureId={scroll.exposureId}
            onOpen={() => {
              void ask.openReady();
            }}
          />
        </View>
      </View>
      {ask.open && madeToOrder ? (
        <EncounterOverlay label="Ask" presentation="sheet" onClose={ask.close}>
          <RequestPanel session={ask.session} onClose={ask.close} ask={{ scroll }} />
        </EncounterOverlay>
      ) : null}
      <EvidencePanel scope={scope} exposureId={scroll.exposureId} />
    </>
  );
}

function SignedInScroll({ scope, assetId }: { readonly scope: AccountScope; readonly assetId: string }) {
  const router = useRouter();
  const { session, state } = useScrollSession(scope, assetId, EVERY_READER);
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);
  useDocumentTitle('Scroll');
  switch (state.status) {
    case 'ready':
      return state.reader === 'article' ? (
        <ReadyScroll scope={scope} scroll={state.scroll} />
      ) : (
        <ReadyScrollFolio key={state.scroll.exposureId} scope={scope} scroll={state.scroll} />
      );
    case 'opening':
    case 'loading':
    case 'activating':
      return (
        <Frame>
          <Skeleton rows={3} label="Opening the Scroll" />
        </Frame>
      );
    case 'unavailable':
      return (
        <Frame>
          <StateBlock
            title="This Scroll isn't available"
            body="It may have been removed, or it isn't yours to open."
            actions={[
              {
                label: 'Go to Explore',
                role: 'link',
                href: '/explore',
                variant: 'primary',
                onPress: () => router.replace('/explore'),
              },
            ]}
          />
        </Frame>
      );
    case 'needs_update':
      return (
        <Frame>
          <StateBlock title="This needs an app update" body="This version of KnowScroll can't show this Scroll yet." />
        </Frame>
      );
    case 'offline':
      return (
        <Frame>
          <OfflineState body="This Scroll opens once you're back online." onRetry={() => session.start()} />
        </Frame>
      );
    case 'error':
      return (
        <Frame>
          <ErrorState
            title="Couldn't open this Scroll"
            body="Something went wrong on our side. Try again in a moment."
            onRetry={() => session.start()}
          />
        </Frame>
      );
  }
}

/**
 * `/scroll/[assetId]` (D-006 d): opens an admitted Scroll for the signed-in person (the exposure
 * and its lineage), renders it, records what is read, and restores the position by block. Signed
 * out, it asks for the sign-in the rest of the app uses; an address that is not an asset is
 * "isn't available".
 */
export function ScrollScreen() {
  const params = useLocalSearchParams<{ assetId?: string | string[] }>();
  const assetId = firstOf(params.assetId);
  const router = useRouter();
  const { state } = useAccountScope();
  if (assetId === undefined || !UUID.test(assetId)) {
    return (
      <Frame>
        <StateBlock
          title="This Scroll isn't available"
          body="The address doesn't name a Scroll."
          actions={[
            {
              label: 'Go to Explore',
              role: 'link',
              href: '/explore',
              variant: 'primary',
              onPress: () => router.replace('/explore'),
            },
          ]}
        />
      </Frame>
    );
  }
  if (state.status === 'signed_in') return <SignedInScroll scope={state.scope} assetId={assetId.toLowerCase()} />;
  return (
    <Frame>
      <StateBlock
        title={state.status === 'unavailable' ? "Can't reach KnowScroll" : "You're not signed in"}
        body={
          state.status === 'unavailable'
            ? 'This Scroll opens once the connection is back.'
            : 'Sign in with your email to read it.'
        }
        actions={
          state.status === 'unavailable'
            ? []
            : [
                {
                  label: 'Sign in',
                  role: 'link',
                  href: '/welcome',
                  variant: 'primary',
                  onPress: () => router.navigate('/welcome'),
                },
              ]
        }
      />
    </Frame>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: content.paper, paddingHorizontal: layout.gutter },
  bar: { minHeight: 48, justifyContent: 'center', alignItems: 'flex-start' },
  state: { paddingTop: spacing[9], alignItems: 'center' },
  article: { flex: 1, backgroundColor: content.paper },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: layout.gutter,
    paddingBottom: spacing[2],
  },
  spacer: { flex: 1 },
  askNotices: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // The reader's own column, so the notice does not stretch across a desktop window.
  askNoticeColumn: {
    width: '100%',
    maxWidth: layout.measureDesktop + 2 * layout.gutter + spacing[8],
    paddingHorizontal: spacing[4],
    gap: spacing[2],
  },
});
