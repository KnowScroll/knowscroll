import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import {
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
import { recorderFor } from './reading-recorder';
import { placeOfAnchor, type OpenedScroll } from './scroll-session';
import { RequestNotice } from '../encounter/encounter-notices';
import { EncounterOverlay } from '../encounter/encounter-overlay';
import { RequestPanel } from '../requests/request-panel';
import { ScrollReaderSurface } from './scroll-reader-surface';
import { forgetPartLeft, partLeftFor } from './part-left';
import { useAddressMoves } from './use-address-moves';
import { useDirectAsk } from './use-direct-ask';
import { useScrollSession } from './use-scroll-session';
import { readResume, writeResume } from '../encounter/encounter-history';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route value: Expo Router gives a string, or the list when the parameter repeats. */
function firstOf(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Back to the screen before this one, or to Explore when there is none. */
function useBack() {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace('/explore');
  };
}

/** One quiet screen for every state that is not the Scroll itself. */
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

/** What to say when saving or the remembered place is not settled (shown over the Scroll). */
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

/**
 * A Scroll on its own address. The recorder starts only now: the exposure was activated before this mounted, so every observation has
 * lineage. It reports through the scope's durable outbox, and when the screen unmounts it reports the final time. The paragraph the person
 * reached is remembered, and the Scroll opens there again. The Parts are the ones the server admitted for this Scroll, opened by address
 * (D-184). There is no encounter here, so the source of a question asked from it is this Scroll's own exposure.
 */
function ReadyScroll({ scope, scroll }: { readonly scope: AccountScope; readonly scroll: OpenedScroll }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const back = useBack();
  const siblings = useFormatSiblings(scope, scroll.exposureId, 'scroll');
  const params = useLocalSearchParams<{ anchor?: string | string[] }>();
  const { breakpoint } = useDisplay();
  const narrow = breakpoint === 'compact' || breakpoint === 'phone';
  useDocumentTitle(scroll.document.title);
  const [recorder] = useState(() => recorderFor(scope, scroll));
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
  const stopChanged = useCallback(
    (stopId: string | undefined) => {
      if (stopId !== undefined) remember(stopId);
    },
    [remember],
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
        onStopChange={stopChanged}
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
  const { session, state } = useScrollSession(scope, assetId);
  const { anchor } = useLocalSearchParams<{ anchor?: string | string[] }>();
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);
  useDocumentTitle('Scroll');
  switch (state.status) {
    case 'ready':
      // The reader takes its place when it opens, so another place in the same Scroll is another reader.
      return (
        <ReadyScroll key={`${state.scroll.exposureId} ${firstOf(anchor) ?? ''}`} scope={scope} scroll={state.scroll} />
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
  askNotices: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // The reader's own column, so the notice does not stretch across a desktop window.
  askNoticeColumn: {
    width: '100%',
    maxWidth: layout.measureDesktop + 2 * layout.gutter + spacing[8],
    paddingHorizontal: spacing[4],
    gap: spacing[2],
  },
});
