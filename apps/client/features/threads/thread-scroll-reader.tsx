import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createThreadPlaces, type AccountScope, type ThreadPlacesController } from '@knowscroll/client-core';
import type { ContentThreadRef, ThreadEpisode } from '@knowscroll/contracts';
import { StateBlock } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useAccountScope } from '../../providers/account-scope';
import { PartEnd } from './part-end';
import { OpenScroll, ThreadScroll } from './scroll-open';
import { partFromParam, readInThreadHref, threadHref, threadRefFromParams } from './thread-links';
import { askToWatch } from './watch-next';

const VERSION = 'content-thread.v1' as const;

/** The foot of a Scroll that is a part of a series: it says where the person is, and leads on (D-509). */
function EndOfPart({
  scope,
  thread,
  assetId,
  part,
  places,
  onBack,
}: {
  readonly scope: AccountScope;
  readonly thread: ContentThreadRef;
  readonly assetId: string;
  readonly part: number;
  readonly places: ThreadPlacesController;
  readonly onBack: () => void;
}) {
  const router = useRouter();
  const state = useSyncExternalStore(places.subscribe, places.getState, places.getState);
  // Only for what comes next: without it the card still says what it can.
  const { data: episodes } = useQuery({
    queryKey: scope.queryKey('thread-parts', thread.threadId),
    queryFn: async () => {
      const view = await scope.api.threads.read({ version: VERSION, readId: newCommandId(), thread, limit: 1 });
      return view.status === 'ready' ? view.episodes : [];
    },
    staleTime: 60_000,
  });
  if (state.phase === 'unavailable') return null;
  const hrefOf = (episode: ThreadEpisode) =>
    episode.kind === 'reel' ? undefined : readInThreadHref(thread, episode.assetId, episode.part);
  return (
    <PartEnd
      assetId={assetId}
      part={part}
      episodes={episodes === undefined || episodes.length === 0 ? undefined : episodes}
      places={state.places}
      hidden={state.hidden}
      hrefOf={hrefOf}
      // A deliberate share: sent even while recording is paused, but never while the person hides (D-153).
      onFinished={(finished) => places.report(finished, 'finished', 'explicit')}
      onNext={(episode) => {
        const href = hrefOf(episode);
        // In the place of this part, so Back still goes to the thread.
        if (href !== undefined) return router.replace(href);
        askToWatch(thread.threadId, episode.assetId);
        onBack();
      }}
      onBack={onBack}
    />
  );
}

/**
 * Renders nothing; mounted only once the Scroll has opened. It tells the thread this person is on the part, and
 * so only a part that really opened is ever told: a Read that failed (offline, an error, nothing to show) tells
 * nothing, and a place never moves back to undo a wrong one (D-153, D-235). The controller sends nothing while
 * recording is paused.
 */
function StartedPart({ places, part }: { readonly places: ThreadPlacesController; readonly part: number }) {
  useEffect(() => {
    void places.report(part, 'on');
  }, [places, part]);
  return null;
}

function ReaderBody({
  scope,
  thread,
  assetId,
  part,
}: {
  readonly scope: AccountScope;
  readonly thread: ContentThreadRef;
  readonly assetId: string;
  /** The part of the thread's series this Scroll is, when the address says so. */
  readonly part: number | undefined;
}) {
  const router = useRouter();
  const [places] = useState(() => createThreadPlaces({ scope, thread, newId: newCommandId }));
  useEffect(() => {
    if (part !== undefined) void places.load();
  }, [part, places]);
  const backToThread = () => router.replace(threadHref(thread));
  // The thread is usually the screen before this one; on a reloaded address there is nothing before it.
  const leave = () => (router.canGoBack() ? router.back() : backToThread());
  const finish =
    part === undefined ? undefined : (
      <EndOfPart scope={scope} thread={thread} assetId={assetId} part={part} places={places} onBack={leave} />
    );
  const started = part === undefined ? null : <StartedPart places={places} part={part} />;
  return (
    <OpenScroll scope={scope} assetId={assetId} onBack={leave}>
      {(scroll) => (
        <>
          {started}
          <ThreadScroll
            scope={scope}
            scroll={scroll}
            onBack={leave}
            endSlot={finish}
            thread={{ ref: thread, name: 'this thread' }}
          />
        </>
      )}
    </OpenScroll>
  );
}

/**
 * `/threads/<id>/read/<assetId>`: a Scroll of the thread, read in full, with a way to share a
 * moment of it back into the thread. Reading here is an ordinary encounter of the original
 * Scroll; the share control only writes a message into the thread.
 */
export function ThreadScrollReaderScreen(params: {
  readonly threadId: string;
  readonly assetId: string;
  readonly m?: string | undefined;
  readonly r?: string | undefined;
  readonly p?: string | undefined;
}) {
  const { state } = useAccountScope();
  const router = useRouter();
  const thread = threadRefFromParams(params);
  if (state.status !== 'signed_in' || thread === undefined)
    return (
      <StateBlock
        title="This Scroll isn’t available here"
        body="Open it from the thread."
        actions={[
          { label: 'Back', onPress: () => (router.canGoBack() ? router.back() : router.replace('/conversations')) },
        ]}
      />
    );
  return (
    <ReaderBody
      scope={state.scope}
      thread={thread}
      assetId={params.assetId.toLowerCase()}
      part={partFromParam(params.p)}
    />
  );
}
