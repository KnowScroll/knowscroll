import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import {
  Button,
  ErrorState,
  FormatSwitch,
  IconButton,
  OfflineState,
  Skeleton,
  StateBlock,
  useDisplay,
  type ReaderHandle,
} from '@knowscroll/ui';
import { useFormatSiblings } from '../encounter/use-format-siblings';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScope } from '../../providers/account-scope';
import { useMadeToOrder } from '../../providers/made-to-order';
import { useStatusIcons } from '../shell/status-icons';
import { EvidencePanel } from '../diagnostics/evidence-panel';
import { recorderFor } from './reading-recorder';
import { placeOfAnchor, type OpenedScroll } from './scroll-session';
import { RequestNotice } from '../encounter/encounter-notices';
import { EncounterOverlay } from '../encounter/encounter-overlay';
import { RequestPanel } from '../requests/request-panel';
import { SaveNotices, useDirectSave } from './direct-save';
import { ScrollReaderSurface } from './scroll-reader-surface';
import { useAddressMoves } from './use-address-moves';
import { useDirectAsk } from './use-direct-ask';
import { useOwnPlace } from './use-own-place';
import { usePartArrival } from './use-part-arrival';
import { useScrollSession } from './use-scroll-session';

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
  useStatusIcons('dark');
  return (
    <View role="main" style={[styles.ground, { paddingTop: insets.top + spacing[3] }]}>
      <View style={styles.bar}>
        <IconButton icon="back" label="Back" onPress={back} />
      </View>
      <View style={styles.state}>{children}</View>
    </View>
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
  const { resumed, stopChanged, capture } = useOwnPlace(scope, scroll, reader);
  const save = useDirectSave(scope, scroll, capture);
  const currentPlace = useCallback(() => reader.current?.capture(), []);
  const ask = useDirectAsk(scope, scroll, currentPlace);
  // The Ask sheet is a way into a Scroll made to order: it is drawn only while the API says those are on (D-436).
  const madeToOrder = useMadeToOrder();
  useLayoutEffect(() => {
    recorder.start();
    return () => recorder.end();
  }, [recorder]);
  const anchor = firstOf(params.anchor);
  const anchored = anchor === undefined ? undefined : placeOfAnchor(scroll, anchor);
  const initialStopId = anchor === undefined ? resumed : anchored;
  const moves = useAddressMoves(scope, scroll.exposureId);
  const { partLabel, arrival } = usePartArrival(scope, scroll, moves);
  return (
    <>
      <ScrollReaderSurface
        scroll={scroll}
        observer={recorder.observer}
        paused={!focused || ask.open}
        initialStopId={initialStopId}
        placeGone={anchor !== undefined && anchored === undefined}
        handleRef={reader}
        onStopChange={stopChanged}
        partLabel={partLabel}
        arrival={arrival}
        moves={{
          universe: () => router.navigate('/universe'),
          save: save.move,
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
        }}
        moreBody={(close, shareScroll) => (
          <Button
            label="Share this Scroll"
            icon="share"
            onPress={() => {
              close();
              shareScroll();
            }}
          />
        )}
      />
      <View style={[styles.askNotices, { top: insets.top + spacing[3] + 72 }]} pointerEvents="box-none">
        <View style={styles.askNoticeColumn} pointerEvents="box-none">
          <SaveNotices save={save} />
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
