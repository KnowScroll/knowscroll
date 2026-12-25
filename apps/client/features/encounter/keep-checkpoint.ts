import type { AccountScope, KeepPlaceHandle, KeepPlaceState } from '@knowscroll/client-core';
import { checkpointPosition, keepBridgeFor, refreshKeep } from '../saved/keep-place-bridge';
import type { EncounterEntry, PrivatePosition } from './encounter-history';

interface KeepCheckpointHost {
  readonly scope: AccountScope;
  /** False once the session or its account scope has ended. */
  readonly valid: () => boolean;
  readonly current: () => EncounterEntry | undefined;
  /** The entry is in front of the person: Explore is showing and no sheet covers it. */
  readonly inFront: () => boolean;
  /** The session is on an open entry, not between two of them. */
  readonly active: () => boolean;
  readonly publish: (keepPlace: KeepPlaceState | undefined) => void;
}

/**
 * The saved place of the entry on screen: one Keep handle, owned by exactly one entry, and the writes of earlier handles
 * that have not settled yet.
 */
export function createKeepCheckpoint({ scope, valid, current, inFront, active, publish }: KeepCheckpointHost) {
  let checkpoint: KeepPlaceHandle | undefined;
  let checkpointOwner: { entry: EncounterEntry; assetId: string; assetRevision: number } | undefined;
  let checkpointOff: (() => void) | undefined;
  let checkpointSerial = 0;
  const retiring = new Map<KeepPlaceHandle, () => void>();
  function retire(handle: KeepPlaceHandle) {
    const complete = () => {
      const state = handle.getState();
      if (state.write !== 'idle' && state.status !== 'ended') return;
      retiring.get(handle)?.();
      retiring.delete(handle);
      handle.release();
    };
    retiring.set(handle, handle.subscribe(complete));
    complete();
  }
  function release() {
    checkpointSerial++;
    checkpointOff?.();
    checkpointOff = undefined;
    if (checkpoint) {
      const state = checkpoint.getState();
      if (valid() && state.write !== 'idle' && retiring.size < 20) retire(checkpoint);
      else checkpoint.release();
    }
    checkpoint = undefined;
    checkpointOwner = undefined;
    publish(undefined);
  }
  // A scalar Reel position is valid for many assets; handle ownership must be exact, too.
  function handleFor(entry = current()) {
    return entry &&
      checkpointOwner?.entry === entry &&
      checkpointOwner.assetId === entry.offer.assetId &&
      checkpointOwner.assetRevision === entry.offer.assetRevision
      ? checkpoint
      : undefined;
  }
  function ensure(entry: EncounterEntry) {
    if (handleFor(entry)) return handleFor(entry);
    release();
    checkpoint = keepBridgeFor(scope).retain({
      assetId: entry.offer.assetId,
      assetRevision: entry.offer.assetRevision,
    });
    if (!checkpoint) return undefined;
    checkpointOwner = { entry, assetId: entry.offer.assetId, assetRevision: entry.offer.assetRevision };
    const handle = checkpoint;
    // The newly retained handle now owns any earlier pending command for this exact target.
    for (const [previous, off] of retiring) {
      const target = previous.getState().snapshot?.target;
      if (target?.assetId !== entry.offer.assetId || target.assetRevision !== entry.offer.assetRevision) continue;
      off();
      retiring.delete(previous);
      previous.release();
    }
    checkpointOff = handle.subscribe(() => {
      if (valid() && handleFor() === handle) publish(handle.getState());
    });
    return handle;
  }
  return {
    /** The handle that `entry` (the current one, unless named) owns now. */
    handleFor,
    ensure,
    release,
    /** A place the history has just captured, written if the entry is saved and the place is new. */
    record(entry: EncounterEntry, captured: PrivatePosition) {
      const handle = handleFor(entry);
      if (!valid() || !entry.context.actions.saved || !handle) return;
      const position = checkpointPosition(entry, captured);
      const state = handle.getState();
      if (!position || state.status !== 'ready' || state.snapshot?.status !== 'available') return;
      if (
        state.snapshot.place.status === 'set' &&
        JSON.stringify(state.snapshot.place.position) === JSON.stringify(position)
      )
        return;
      handle.setPosition(position);
    },
    /** The place an entry is at when its Save is confirmed. */
    async saveActualPlace(entry: EncounterEntry) {
      const handle = ensure(entry);
      if (!handle) return;
      try {
        await refreshKeep(scope, handle);
        if (!valid() || current() !== entry || handleFor(entry) !== handle || !inFront()) return;
        const actual = entry.surface?.capture();
        const position = actual && checkpointPosition(entry, actual);
        if (position) handle.setPosition(position);
      } catch {
        if (valid() && handleFor(entry) === handle)
          publish({ ...handle.getState(), status: 'unavailable', reason: 'entry_unavailable' });
      }
    },
    async keepThisPlace() {
      const entry = current();
      if (!valid() || !inFront() || !active() || !entry || entry.disposed) return;
      const capture = entry.surface?.capture();
      const position = capture && checkpointPosition(entry, capture);
      if (!position) return;
      ensure(entry);
      const handle = handleFor(entry);
      if (!handle) {
        publish({ status: 'unavailable', write: 'idle', reason: 'entry_unavailable' });
        return;
      }
      const serial = ++checkpointSerial;
      publish(handle.getState());
      try {
        await refreshKeep(scope, handle);
        if (
          !valid() ||
          serial !== checkpointSerial ||
          handleFor(entry) !== handle ||
          current() !== entry ||
          !inFront() ||
          !entry.surface ||
          !active()
        )
          return;
        handle.setPosition(position);
      } catch {
        if (valid() && serial === checkpointSerial && handleFor() === handle)
          publish({ ...handle.getState(), status: 'unavailable', reason: 'entry_unavailable' });
      }
    },
    end() {
      release();
      for (const [handle, off] of retiring) {
        off();
        handle.release();
      }
      retiring.clear();
    },
  };
}
