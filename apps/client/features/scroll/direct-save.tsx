import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type { KeepPosition } from '@knowscroll/contracts';
import { Banner } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { KeepWriteStatus } from '../saved/keep-detail';
import { RemovalNotice } from '../saved/removal-notice';
import { savedRemovalFor, type SavedRemovalState } from '../saved/saved-query';
import { useKeepSurface } from '../saved/use-keep-surface';
import type { SaveMove } from './reader-surface-props';
import type { OpenedScroll } from './scroll-session';

/** Save for a Scroll on its own address: what the reader's Save says and does, and what `SaveNotices` has to tell about it. */
export function useDirectSave(scope: AccountScope, scroll: OpenedScroll, capture: () => KeepPosition | undefined) {
  const { assetId, assetRevision, exposureId } = scroll;
  const target = useMemo(() => ({ assetId, assetRevision }), [assetId, assetRevision]);
  const kept = useKeepSurface(scope, target, exposureId, capture);
  const snapshot = kept.state.place.snapshot;
  const isKept = snapshot?.status === 'available' || snapshot?.status === 'saved_unavailable';
  // Taking a Scroll out of Saved is the Keep removal the Saved list, the Reel and Explore use: five seconds with Undo.
  const removal = useMemo(() => savedRemovalFor(scope, newCommandId), [scope]);
  const removalState = useSyncExternalStore(removal.subscribe, removal.getState, removal.getState);
  const removing: SavedRemovalState | undefined =
    'item' in removalState && removalState.item.assetId === assetId ? removalState : undefined;
  useEffect(() => {
    if (removing?.status === 'confirmed') kept.surface.refresh();
  }, [removing?.status, kept.surface]);
  const saveHere = () => {
    capture();
    void kept.surface.save();
  };
  const move: SaveMove = {
    saved: isKept,
    busy: kept.state.save === 'sending' || removing?.status === 'preparing' || removing?.status === 'sending',
    onPress: () => {
      // A pressed Save takes the Scroll out of Saved, with the same Undo as everywhere else.
      if (isKept && kept.state.save !== 'unknown')
        void removal.prepare({ ...target, savedEntryId: snapshot?.entry.savedEntryId });
      else saveHere();
    },
  };
  return { move, saveHere, kept, removal, removing };
}

/** What to say over the Scroll while saving it, its remembered place or taking it out of Saved is not settled. */
export function SaveNotices({
  save: { saveHere, kept, removal, removing },
}: {
  readonly save: ReturnType<typeof useDirectSave>;
}) {
  const { state, surface } = kept;
  return (
    <>
      {state.save === 'unavailable' ? (
        <Banner kind="info" lead="Couldn't save yet." message="Earlier saves still need confirming." />
      ) : null}
      {state.save === 'unknown' ? (
        <Banner
          kind="error"
          lead="Save wasn't confirmed."
          message="Retrying checks the same save."
          action={{ label: 'Retry Save', onPress: saveHere }}
        />
      ) : null}
      {state.place.write === 'unknown' || state.place.write === 'conflict' ? (
        <KeepWriteStatus
          state={state.place}
          refresh={surface.refresh}
          retry={surface.retry}
          resolve={surface.resolveConflict}
        />
      ) : null}
      <RemovalNotice removal={removing} undo={() => removal.undo()} retry={() => removal.retry()} />
    </>
  );
}
