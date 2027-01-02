import { waitFor } from '@testing-library/react-native';
import { CancelledError } from '@tanstack/react-query';
import {
  scopeOutbox,
  createAccountScope,
  createApiClient,
  memoryStore,
  type AccountScope,
  type AvailableRegionPreview,
} from '@knowscroll/client-core';
import { problemDetails, type RegionEncounterOpenRequest } from '@knowscroll/contracts';
import { ENCOUNTER_CAPABILITIES } from './capabilities';
import type { OpenExposureRequest } from '@knowscroll/contracts';
import { createEncounterSession, type EncounterSession } from './encounter-session';
import type { AvailableKeep } from '../saved/keep-place-bridge';
import type { SetKeepPlace } from '@knowscroll/contracts';
import { sampleCover, sampleScroll } from '../scroll/opened-scroll.fixture';
import { retainReelMuted } from './encounter-history';
import { harness, id, offer, type OfferSpec } from './encounter-session.fixture';

function waitForPhase(
  session: EncounterSession,
  phase: ReturnType<EncounterSession['getState']>['phase'],
): Promise<void> {
  if (session.getState().phase === phase) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = session.subscribe(() => {
      if (session.getState().phase === phase) {
        unsubscribe();
        resolve();
      }
    });
  });
}
async function ready(h: ReturnType<typeof harness>) {
  h.session.setForeground(true);
  h.session.open({ kind: 'discover' });
  await waitForPhase(h.session, 'active');
  const entry = h.session.getState().entry!;
  h.session.mount(entry);
  return entry;
}
const commands = (h: ReturnType<typeof harness>, suffix: string) =>
  h.calls.filter((call) => call.path.endsWith(suffix));

describe('actual encounter controller over CI transport fixtures', () => {
  it('reuses both command IDs after unknown outcomes and never activates a background offer', async () => {
    const h = harness();
    try {
      h.setOpenFailure(true);
      h.session.open({ kind: 'discover' });
      await waitForPhase(h.session, 'offline');
      h.setOpenFailure(false);
      h.session.retry();
      await waitForPhase(h.session, 'ready_offer');
      expect(commands(h, '/open').map((call) => call.body.commandId)).toEqual([
        commands(h, '/open')[0]!.body.commandId,
        commands(h, '/open')[0]!.body.commandId,
      ]);
      expect(commands(h, '/activate')).toHaveLength(0);
      h.setActivationFailure(true);
      h.session.setForeground(true);
      await waitForPhase(h.session, 'offline');
      h.setActivationFailure(false);
      h.session.retry();
      await waitForPhase(h.session, 'active');
      expect(commands(h, '/activate')).toHaveLength(2);
      expect(commands(h, '/activate')[1]!.body).toEqual(commands(h, '/activate')[0]!.body);
      expect(commands(h, '/open')).toHaveLength(2);
      // The backend uses this declaration for eligibility; a capable Reel player must advertise it.
      expect((commands(h, '/open')[0]!.body.capabilities as { documentSchemas: string[] }).documentSchemas).toEqual(
        expect.arrayContaining(['scroll-document.v4', 'reel-document.v1']),
      );
    } finally {
      h.scope.end();
    }
  });

  it('captures before pause, restores Back locally with the same recorder/timebase and uses the latest intent from a parked member', async () => {
    const h = harness();
    let now = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const first = await ready(h);
      const order: string[] = [];
      first.surface = {
        capture: () => {
          order.push('capture');
          return { kind: 'reel', positionMs: 12345, playing: true, muted: true };
        },
        pause: () => {
          order.push('pause');
        },
      };
      const originalSuspend = first.recorder.suspend.bind(first.recorder);
      const suspend = jest.spyOn(first.recorder, 'suspend').mockImplementation(() => {
        order.push('suspend');
        originalSuspend();
      });
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      expect(order).toEqual(['capture', 'pause', 'suspend']);
      suspend.mockRestore();
      const count = h.calls.length;
      const handle = first.recorder;
      expect(h.session.back()).toBe(true);
      expect(h.calls).toHaveLength(count);
      expect(h.session.getState().entry?.recorder).toBe(handle);
      expect(h.session.getState().entry?.position).toEqual({
        kind: 'reel',
        positionMs: 12345,
        // Back restores a Reel paused, whatever it was doing when it was left.
        playing: false,
        muted: true,
      });
      expect(h.session.getState().entry?.restored).toBe(true);
      h.session.mount(first);
      if (first.kind !== 'reel') throw new Error('Reel fixture');
      now = 5000;
      first.recorder.sample({ positionMs: 12345, monotonicMs: now, playing: true, visible: true, buffering: false });
      now = 5500;
      first.recorder.sample({ positionMs: 12845, monotonicMs: now, playing: true, visible: true, buffering: false });
      first.recorder.flush();
      await scopeOutbox(h.scope).drain();
      await waitFor(() =>
        expect(h.batches.flatMap((batch) => batch.events).some((item) => item.kind === 'reel.playback')).toBe(true),
      );
      const event = h.batches.flatMap((batch) => batch.events).find((item) => item.kind === 'reel.playback');
      expect(event?.sessionId).toBe(handle.sessionId);
      expect(event?.kind === 'reel.playback' && event.payload.samples[0]?.activeMs).toEqual([4000, 4500]);
      h.session.navigate({ mode: 'related' });
      await waitForPhase(h.session, 'active');
      const input = commands(h, '/navigate').at(-1)!.body;
      expect(input.from).toEqual({ offerId: first.offer.offerId, exposureId: first.exposureId });
      expect(input.expectedIntentRevision).toBe(2);
    } finally {
      h.scope.end();
      jest.restoreAllMocks();
    }
  });

  it('drops a late document/context response after scope end and purges resume data without resurrection', async () => {
    const h = harness();
    let release: () => void = () => undefined;
    h.setGate(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    h.session.setForeground(true);
    h.session.open({ kind: 'discover' });
    await waitForPhase(h.session, 'activating');
    await waitFor(() => expect(h.calls.some((call) => call.path.endsWith('/context'))).toBe(true));
    h.scope.storage.set('encounter.resume.fixture.2', '{}');
    h.scope.end();
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.session.getState()).toMatchObject({ phase: 'revoked', trail: [] });
    expect(h.store.keys()).toEqual([]);
    expect(commands(h, '/grants')).toHaveLength(0);
    h.session.open({ kind: 'discover' });
    expect(commands(h, '/open')).toHaveLength(1);
  });

  it('refreshes a stale intent without resubmitting it and requires a deliberate move', async () => {
    const h = harness();
    try {
      await ready(h);
      h.setStale(true);
      h.session.navigate({ mode: 'related' });
      await waitForPhase(h.session, 'stale');
      h.session.retry();
      await h.session.refreshContext();
      expect(commands(h, '/navigate')).toHaveLength(1);
      h.session.acknowledgeStale();
      h.setStale(false);
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      expect(commands(h, '/navigate')).toHaveLength(2);
      expect(commands(h, '/navigate')[1]!.body.expectedIntentRevision).toBe(2);
      expect(commands(h, '/navigate')[1]!.body.commandId).not.toBe(commands(h, '/navigate')[0]!.body.commandId);
    } finally {
      h.scope.end();
    }
  });

  it.each(['pending', 'exhausted'] as const)(
    '%s preserves the current member and creates no phantom activation',
    async (status) => {
      const h = harness();
      try {
        const first = await ready(h);
        h.setOutcome(status);
        h.session.navigate({ mode: 'vertical', direction: 'next' });
        await waitForPhase(h.session, status);
        expect(h.session.getState().entry).toBe(first);
        expect(commands(h, '/activate')).toHaveLength(1);
        expect(h.session.getState().trail).toHaveLength(1);
        h.session.resumeCurrent();
        expect(h.session.getState().phase).toBe('active');
      } finally {
        h.scope.end();
      }
    },
  );

  it('Somewhere new stops at the offers, activates nothing until one is picked, then opens that one (E08)', async () => {
    const h = harness();
    try {
      await ready(h);
      h.setOutcome('exhausted');
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'exhausted');
      h.setOutcome('ready');
      h.setBuffered(2);
      expect(h.session.chooseDirection()).toBe(true);
      await waitForPhase(h.session, 'ready_offer');
      const choices = h.session.getState().choices!;
      expect(choices).toHaveLength(3);
      expect(commands(h, '/activate')).toHaveLength(1);
      expect(h.session.canBack()).toBe(true);
      h.session.pickDirection(choices[2]!.offerId);
      await waitForPhase(h.session, 'active');
      expect(commands(h, '/activate')).toHaveLength(2);
      expect((commands(h, '/activate')[1]!.body.target as { offerId: string }).offerId).toBe(choices[2]!.offerId);
      expect(h.session.getState().choices).toBeUndefined();
      expect(h.session.getState().entry!.offer.offerId).toBe(choices[2]!.offerId);
    } finally {
      h.scope.end();
    }
  });

  it('leaving the picker returns to the ending and activates nothing', async () => {
    const h = harness();
    try {
      await ready(h);
      h.setOutcome('exhausted');
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'exhausted');
      h.setOutcome('ready');
      h.setBuffered(1);
      h.session.chooseDirection();
      await waitForPhase(h.session, 'ready_offer');
      expect(h.session.back()).toBe(true);
      const state = h.session.getState();
      expect(state.phase).toBe('exhausted');
      expect(state.choices).toBeUndefined();
      expect(commands(h, '/activate')).toHaveLength(1);
    } finally {
      h.scope.end();
    }
  });

  it('with a single offer Somewhere new opens it at once', async () => {
    const h = harness();
    try {
      await ready(h);
      h.setOutcome('exhausted');
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'exhausted');
      h.setOutcome('ready');
      h.session.chooseDirection();
      await waitForPhase(h.session, 'active');
      expect(h.session.getState().choices).toBeUndefined();
      expect(commands(h, '/activate')).toHaveLength(2);
    } finally {
      h.scope.end();
    }
  });

  it('rolls an unknown action back and retries its exact exposure-linked command', async () => {
    const h = harness();
    try {
      const entry = await ready(h);
      h.setActionFailure(true);
      h.session.act('save');
      await new Promise<void>((resolve) => {
        const unsubscribe = h.session.subscribe(() => {
          if (h.session.getState().actionFailed && !h.session.getState().actionPending) {
            unsubscribe();
            resolve();
          }
        });
      });
      expect(entry.context.actions.saved).toBe(false);
      h.setActionFailure(false);
      h.session.retryAction();
      await new Promise<void>((resolve) => {
        const unsubscribe = h.session.subscribe(() => {
          if (!h.session.getState().actionFailed && !h.session.getState().actionPending) {
            unsubscribe();
            resolve();
          }
        });
      });
      expect(entry.context.actions.saved).toBe(true);
      expect(commands(h, '/actions')[0]!.body).toEqual(commands(h, '/actions')[1]!.body);
      expect(commands(h, '/actions')[0]!.body.exposureId).toBe(entry.exposureId);
    } finally {
      h.scope.end();
    }
  });

  it('retrying an unknown action after Back only reconciles its originating entry', async () => {
    const h = harness();
    try {
      const previous = await ready(h);
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      const origin = h.session.getState().entry!;
      h.setActionFailure(true);
      h.session.act('save');
      await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: true, actionPending: false }));
      expect(origin.context.actions.saved).toBe(false);
      expect(h.session.back()).toBe(true);
      expect(h.session.getState().entry).toBe(previous);
      const previousActions = previous.context.actions;
      h.setActionFailure(false);
      h.session.retryAction();
      // Save stays unconfirmed until the originating command acknowledges, even after Back.
      expect(origin.context.actions.saved).toBe(false);
      expect(previous.context.actions).toBe(previousActions);
      await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: false, actionPending: false }));
      expect(origin.context.actions.saved).toBe(true);
      expect(previous.context.actions).toBe(previousActions);
      expect(previous.context.actions.saved).toBe(false);
      expect(h.session.getState().entry).toBe(previous);
      expect(commands(h, '/actions')[1]!.body).toEqual(commands(h, '/actions')[0]!.body);
      expect(commands(h, '/actions')[1]!.body.exposureId).toBe(origin.exposureId);
    } finally {
      h.scope.end();
    }
  });

  it('a Save confirmed after Back does not take the Keep place over for the entry left behind', async () => {
    const h = harness();
    try {
      await ready(h);
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      const origin = h.session.getState().entry!;
      h.setActionFailure(true);
      h.session.act('save');
      await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: true, actionPending: false }));
      h.session.back();
      h.setActionFailure(false);
      h.session.retryAction();
      await waitFor(() => expect(h.session.getState()).toMatchObject({ actionFailed: false, actionPending: false }));
      expect(origin.context.actions.saved).toBe(true);
      expect(commands(h, '/keep/read')).toHaveLength(0);
      expect(h.session.getState().keepPlace).toBeUndefined();
    } finally {
      h.scope.end();
    }
  });

  it('keeps the context an opening has read, so the screen does not ask for it again', async () => {
    const h = harness();
    try {
      const entry = await ready(h);
      expect(h.scope.queryClient.getQueryData(h.scope.queryKey('encounter', 'context', entry.exposureId))).toEqual(
        entry.context,
      );
    } finally {
      h.scope.end();
    }
  });

  it('a move given up while its entry loads leaves nothing recorded for that entry', async () => {
    const h = harness();
    let release: () => void = () => undefined;
    try {
      await h.scope.recording!.refresh();
      const first = await ready(h);
      h.setContextNotFound(true);
      const gone: unknown = await h.scope.api.experience
        .exposureContext({ exposureId: first.exposureId })
        .catch((error: unknown) => error);
      h.setContextNotFound(false);
      h.setGate(
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      h.setOffers(['scroll']);
      const reads = commands(h, '/context').length;
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitFor(() => expect(commands(h, '/context')).toHaveLength(reads + 1));
      // The entry on screen turns out to be gone, which ends the move with it.
      h.session.contextFailure(first.exposureId, gone);
      expect(h.session.getState().phase).toBe('revoked');
      h.setOutcome('exhausted');
      release();
      // A new open is refused until the move has unwound.
      await waitFor(() => expect(h.session.open({ kind: 'discover' })).toBe(true));
      expect(commands(h, '/document')).toHaveLength(1);
      await scopeOutbox(h.scope).drain();
      expect(h.batches.flatMap((batch) => batch.events).filter((event) => event.kind.startsWith('scroll.'))).toEqual(
        [],
      );
    } finally {
      release();
      h.scope.end();
    }
  });

  it('ignores a deferred departed-entry context refusal after Back to an authorized member', async () => {
    const h = harness();
    try {
      const previous = await ready(h);
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      const departed = h.session.getState().entry!;
      let release: () => void = () => undefined;
      h.setGate(
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      const count = commands(h, '/context').length;
      const refreshing = h.session.refreshContext();
      await waitFor(() => expect(commands(h, '/context')).toHaveLength(count + 1));
      expect(h.session.back()).toBe(true);
      h.setContextNotFound(true);
      release();
      await refreshing;
      expect(h.session.getState().phase).toBe('active');
      expect(h.session.getState().entry).toBe(previous);
      expect(h.session.getState().entry).not.toBe(departed);
      expect(h.session.getState().contextReady).toBeUndefined();
    } finally {
      h.scope.end();
    }
  });

  it('a Reel that was playing under a sheet plays on when it closes, but a parked entry returns paused', async () => {
    const h = harness();
    try {
      await ready(h);
      const entry = h.session.getState().entry!;
      h.session.bindSurface(entry, {
        capture: () => ({ kind: 'reel', positionMs: 5000, playing: true, muted: false }),
        pause: jest.fn(),
      });
      h.session.setOverlay(true);
      expect(entry.resumePlaying).toBeFalsy();
      h.session.setOverlay(false);
      expect(entry.resumePlaying).toBe(true);
      // Leaving (a tab detour, Back, another subject) is not a sheet closing.
      h.session.bindSurface(entry, { capture: () => undefined, pause: jest.fn() });
      h.session.park(entry);
      expect(entry.resumePlaying).toBe(false);
    } finally {
      h.scope.end();
    }
  });

  it('Back restores a Reel paused, so closing a sheet afterwards never starts it with sound', async () => {
    const h = harness();
    try {
      await ready(h);
      const first = h.session.getState().entry!;
      h.session.bindSurface(first, {
        capture: () => ({ kind: 'reel', positionMs: 5000, playing: true, muted: false }),
        pause: jest.fn(),
      });
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      expect(first.position).toMatchObject({ playing: true });
      expect(h.session.back()).toBe(true);
      expect(h.session.getState().entry).toBe(first);
      expect(first.position).toMatchObject({ positionMs: 5000, playing: false });
      h.session.setOverlay(true);
      h.session.setOverlay(false);
      expect(first.resumePlaying).toBeFalsy();
    } finally {
      h.scope.end();
    }
  });

  it('returning from another tab restores a Reel paused, so a sheet closed before its source restores never plays it', async () => {
    const h = harness();
    try {
      await ready(h);
      const first = h.session.getState().entry!;
      h.session.bindSurface(first, {
        capture: () => ({ kind: 'reel', positionMs: 7000, playing: true, muted: false }),
        pause: jest.fn(),
      });
      h.session.setForeground(false);
      expect(first.position).toMatchObject({ positionMs: 7000, playing: true });
      h.session.setForeground(true);
      expect(first.position).toMatchObject({ positionMs: 7000, playing: false });
      h.session.setOverlay(true);
      h.session.setOverlay(false);
      expect(first.resumePlaying).toBeFalsy();
    } finally {
      h.scope.end();
    }
  });

  it('a trail jump restores the earlier Reel paused, so a sheet closed afterwards never plays it', async () => {
    const h = harness();
    try {
      await ready(h);
      const first = h.session.getState().entry!;
      h.session.bindSurface(first, {
        capture: () => ({ kind: 'reel', positionMs: 3000, playing: true, muted: false }),
        pause: jest.fn(),
      });
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      const second = h.session.getState().entry!;
      expect(second).not.toBe(first);
      h.session.restore(first.exposureId);
      expect(h.session.getState().entry).toBe(first);
      expect(first.position).toMatchObject({ positionMs: 3000, playing: false });
      h.session.setOverlay(true);
      h.session.setOverlay(false);
      expect(first.resumePlaying).toBeFalsy();
    } finally {
      h.scope.end();
    }
  });

  it('a context refetch that a newer one replaced is not "offline"', async () => {
    const h = harness();
    try {
      await ready(h);
      const exposureId = h.session.getState().entry!.exposureId;
      h.session.contextFailure(exposureId, new CancelledError());
      expect(h.session.getState().phase).toBe('active');
      h.session.contextFailure(exposureId, new TypeError('Failed to fetch'));
      expect(h.session.getState().phase).toBe('offline');
    } finally {
      h.scope.end();
    }
  });

  it('an evicted entry cannot regain an in-memory media grant through a retained callback', async () => {
    const h = harness();
    try {
      const first = await ready(h);
      const retained = h.session.mediaGrant(first);
      expect(retained.active()).toBe(true);
      expect(retained.get()).toBeDefined();
      for (let index = 0; index < 20; index += 1) {
        h.session.navigate({ mode: 'vertical', direction: 'next' });
        await waitForPhase(h.session, 'active');
      }
      expect(first.disposed).toBe(true);
      expect(retained.active()).toBe(false);
      retained.set({ path: '/media/late-fixture', expiresAt: '2099-10-20T18:00:00.000Z' });
      expect(retained.get()).toBeUndefined();
      expect(first.kind === 'reel' && first.mediaGrant).toBeUndefined();
    } finally {
      h.scope.end();
    }
  });

  it('explicit Saved revisit sends the immutable revision without a local position on the wire', async () => {
    const h = harness();
    try {
      h.session.setForeground(true);
      h.session.open({ kind: 'return', assetId: offer(0).assetId, assetRevision: 2 });
      await waitForPhase(h.session, 'active');
      const input = commands(h, '/open')[0]!.body as unknown as OpenExposureRequest;
      expect(input.target).toEqual({ kind: 'return', assetId: offer(0).assetId, assetRevision: 2 });
      expect(input.capabilities.documentSchemas).toEqual(
        expect.arrayContaining(['scroll-document.v4', 'reel-document.v1']),
      );
      expect(JSON.stringify(input)).not.toMatch(/positionMs|blockId|offsetWithinBlock/);
    } finally {
      h.scope.end();
    }
  });
});

describe('Not interested from the encounter (P03, D-055)', () => {
  it('saves first, closes the sheet, moves on, and Undo returns to the subject left behind', async () => {
    const h = harness();
    try {
      const first = await ready(h);
      h.session.setOverlay(true);
      await expect(h.session.notInterested()).resolves.toBe(true);
      expect(h.session.getState().overlay).toBe(false);
      expect(commands(h, '/not-interested')).toHaveLength(1);
      expect(commands(h, '/not-interested')[0]!.body).toMatchObject({ assetId: first.offer.assetId });
      await waitFor(() => expect(commands(h, '/navigate')).toHaveLength(1));
      expect(commands(h, '/navigate')[0]!.body.intent).toEqual({ mode: 'vertical', direction: 'next', format: 'reel' });
      await waitFor(() => expect(h.session.getState().entry?.exposureId).not.toBe(first.exposureId));
      expect(h.session.feedback.getState().notInterested).toMatchObject({ status: 'acknowledged' });

      await expect(h.session.undoNotInterested()).resolves.toBe(true);
      expect(commands(h, '/not-interested/undo')).toHaveLength(1);
      expect(commands(h, '/not-interested/undo')[0]!.body).toMatchObject({ assetId: first.offer.assetId });
      expect(h.session.getState().entry?.exposureId).toBe(first.exposureId);
      // Taking it back is not a new encounter: nothing was activated again.
      expect(commands(h, '/activate')).toHaveLength(2);
    } finally {
      h.scope.end();
    }
  });

  it('moves nothing and keeps the sheet open when the save is not confirmed, and Retry repeats the same command', async () => {
    const h = harness();
    try {
      const first = await ready(h);
      h.setFeedbackFailure(true);
      h.session.setOverlay(true);
      await expect(h.session.notInterested()).resolves.toBe(false);
      expect(h.session.getState().overlay).toBe(true);
      expect(h.session.getState().entry?.exposureId).toBe(first.exposureId);
      expect(commands(h, '/navigate')).toHaveLength(0);
      expect(h.session.feedback.getState().notInterested).toMatchObject({ status: 'failed', step: 'mark' });

      h.setFeedbackFailure(false);
      await expect(h.session.retryNotInterested()).resolves.toBe(true);
      const sent = commands(h, '/not-interested');
      expect(sent).toHaveLength(2);
      expect(sent[1]!.body.commandId).toBe(sent[0]!.body.commandId);
      expect(h.session.getState().overlay).toBe(false);
      await waitFor(() => expect(commands(h, '/navigate')).toHaveLength(1));
    } finally {
      h.scope.end();
    }
  });

  it('opens the report menu as its own overlay owner and a form directly from the ⋯ menu', async () => {
    const h = harness();
    try {
      await ready(h);
      h.session.openFeedback();
      expect(h.session.getState()).toMatchObject({ overlay: true, overlayOwner: 'feedback', feedbackStart: 'menu' });
      h.session.setOverlay(false);
      h.session.openFeedback('abuse');
      expect(h.session.getState()).toMatchObject({ overlay: true, overlayOwner: 'feedback', feedbackStart: 'abuse' });
      h.session.setOverlay(false);
      expect(h.session.getState()).toMatchObject({ overlay: false, overlayOwner: undefined, feedbackStart: undefined });
      // Opening the menu or a form sends nothing: only Send does.
      expect(h.calls.filter((call) => call.path.startsWith('/v1/feedback'))).toHaveLength(0);
    } finally {
      h.scope.end();
    }
  });
});

describe('request overlay ownership', () => {
  it('parks before opening, creates no encounter or observations, and Back restores paused sound/position', async () => {
    const h = harness();
    try {
      const entry = await ready(h);
      retainReelMuted(h.scope, entry, true);
      const calls = h.calls.length;
      const events = h.batches.length;
      const order: string[] = [];
      entry.surface = {
        capture: () => {
          order.push('capture');
          return { kind: 'reel', positionMs: 12345, playing: true, muted: true };
        },
        pause: () => {
          order.push('pause');
        },
      };
      h.session.openRequest('scroll');
      expect(order).toEqual(['capture', 'pause']);
      expect(h.session.getState()).toMatchObject({ overlay: true, overlayOwner: 'request' });
      expect(h.session.getState().entry).toBe(entry);
      expect(h.session.getState().trail).toHaveLength(1);
      expect(h.calls).toHaveLength(calls);
      expect(h.batches).toHaveLength(events);
      expect(h.session.requests.getState().source).toEqual({
        exposureId: entry.exposureId,
        assetId: entry.offer.assetId,
        assetRevision: 2,
        session: { sessionId: entry.sessionId, expectedIntentRevision: 1 },
      });
      h.session.setForeground(false);
      expect(h.session.back()).toBe(true);
      expect(h.session.getState().overlay).toBe(false);
      expect(entry.restored).toBe(true);
      expect(entry.position).toEqual({ kind: 'reel', positionMs: 12345, playing: true, muted: true });
      expect(entry.kind === 'reel' && entry.muted).toBe(true);
      expect(h.calls).toHaveLength(calls);
    } finally {
      h.scope.end();
    }
  });
  it('changes path ownership to Ask without another history member and purges private draft on scope end', async () => {
    const h = harness();
    try {
      await ready(h);
      h.session.setOverlay(true);
      h.session.openRequest();
      h.session.requests.edit({ text: 'private draft' });
      expect(h.session.getState()).toMatchObject({ overlay: true, overlayOwner: 'request' });
      expect(h.session.getState().trail).toHaveLength(1);
      h.scope.end();
      expect(h.session.requests.getState().text).toBe('');
      expect(h.session.requests.getState().source).toBeUndefined();
      expect(h.session.getState().trail).toEqual([]);
    } finally {
      h.scope.end();
    }
  });
  it('freezes latest intent for a parked member of the same session and refuses a different global session', async () => {
    const h = harness();
    try {
      const first = await ready(h);
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'active');
      h.session.back();
      h.session.openRequest('scroll');
      expect(h.session.requests.getState().source).toEqual({
        exposureId: first.exposureId,
        assetId: first.offer.assetId,
        assetRevision: first.offer.assetRevision,
        session: { sessionId: first.sessionId, expectedIntentRevision: 2 },
      });
      h.session.back();
      h.setOutcome('pending');
      h.setOutcomeSession(id(999));
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'pending');
      h.session.resumeCurrent();
      h.session.openRequest('scroll');
      expect(h.session.requests.getState().source).toBeUndefined();
      h.session.requests.submit();
      expect(h.session.requests.getState().error).toBe('source');
      expect(h.calls.filter((call) => call.path === '/v1/content/requests')).toEqual([]);
      expect(h.session.getState().entry).toBe(first);
    } finally {
      h.scope.end();
    }
  });
});

// Expo's native Jest mock intentionally returns no UUID. This labelled fixture supplies valid command IDs only.
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));
const jsonFixture = (v: unknown) =>
  new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
/** Authored HTTP fixture over real AccountScope, Keep session and encounter Work; no backend/media. */
function keptFixture(
  kind: 'reel' | 'scroll' = 'reel',
  earlierParts?: readonly { partId: string; paragraphId: string | null }[],
) {
  let next = 5000;
  let membership = id(900);
  let placeRevision = 1;
  let block: string = sampleScroll.paragraphs[0]!.id;
  let position =
    kind === 'reel'
      ? { kind: 'reel' as const, positionMs: 12345.5 }
      : { kind: 'scroll' as const, blockId: block, offsetWithinBlock: 37.5 };
  let replaceOnDocument = false;
  let unavailableSaved: { assetId: string; assetRevision: number } | undefined;
  let readGate: Promise<void> | undefined;
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const boundDocument = { ...sampleScroll, assetId: offer(0).assetId };
  const chosen = {
    ...offer(0),
    assetId: offer(0).assetId,
    assetRevision: kind === 'scroll' ? sampleScroll.revision : 2,
    metadata: { ...offer(0).metadata, kind },
    relation: { kind: 'return' as const },
  };
  const snapshot = (): AvailableKeep => ({
    version: 'keep-place.v1',
    scope: { accountId: id(3), privacyEpoch: 1 },
    target: { assetId: chosen.assetId, assetRevision: chosen.assetRevision },
    status: 'available',
    entry: { assetId: chosen.assetId, assetRevision: chosen.assetRevision, savedEntryId: membership },
    place: { status: 'set', placeRevision, position },
  });
  const scope = createAccountScope({
    account: { accountId: id(3), universeId: id(4), privacyEpoch: 1, email: 'kept@fixture.test' },
    baseUrl: 'https://fixture.test',
    authorization: () => undefined,
    store: memoryStore(),
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      // Explicit current-policy HTTP fixture; independent of the encounter/Keep command log.
      if (path === '/v1/privacy/recording/read')
        return request
          .clone()
          .json()
          .then((input: { readId: string; target: unknown }) => {
            const claim = request.headers.get('x-ks-scope')!.split(':');
            return new Response(
              JSON.stringify({
                version: 'recording-policy.v1',
                ...input,
                scope: { accountId: claim[0], privacyEpoch: Number(claim[1]) },
                revision: 0,
                policy: { on: true, generation: 1 },
              }),
              { headers: { 'content-type': 'application/json' } },
            );
          });
      const body = request.method === 'POST' ? ((await request.json()) as Record<string, unknown>) : {};
      calls.push({ path, body });
      const context = {
        exposureId: id(400),
        assetId: chosen.assetId,
        assetRevision: chosen.assetRevision,
        revision: 1,
        session: { sessionId: id(1), intentRevision: 1 },
        actions: { saved: true, liked: false, hidden: false },
        variants: [],
        continuations: {
          seriesNext: { status: 'unavailable', reason: 'series_boundary' },
          seriesPrevious: { status: 'unavailable', reason: 'series_boundary' },
          related: { status: 'unavailable', reason: 'no_related_ready' },
        },
      };
      if (path.endsWith('/keep/read')) {
        await readGate;
        return jsonFixture(
          unavailableSaved
            ? {
                version: 'keep-place.v1',
                scope: snapshot().scope,
                target: unavailableSaved,
                status: 'saved_unavailable',
                entry: { ...unavailableSaved, savedEntryId: membership },
              }
            : snapshot(),
        );
      }
      if (path.endsWith('/keep/place')) {
        const b = body as unknown as SetKeepPlace;
        position = b.position;
        placeRevision = b.expectedPlaceRevision + 1;
        return jsonFixture({
          version: 'keep-place.v1',
          scope: snapshot().scope,
          commandId: b.commandId,
          recordedAt: '2026-10-22T00:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'keep.place.set',
          entry: b.entry,
          basePlaceRevision: b.expectedPlaceRevision,
          acceptedPlaceRevision: placeRevision,
        });
      }
      if (path.endsWith('/open'))
        return jsonFixture({
          commandId: body.commandId,
          sessionId: id(1),
          intentRevision: 1,
          revision: 1,
          decisionId: id(2),
          replayed: false,
          status: 'ready',
          offer: chosen,
          bufferedOffers: [],
        });
      if (path.endsWith('/activate'))
        return jsonFixture({
          commandId: body.commandId,
          sessionId: id(1),
          intentRevision: 1,
          offerId: chosen.offerId,
          exposureId: id(400),
          assetId: chosen.assetId,
          assetRevision: chosen.assetRevision,
          kind,
          activatedAt: '2026-10-22T00:00:00.000Z',
          revision: 1,
          replayed: false,
        });
      if (path.endsWith('/context')) return jsonFixture(context);
      if (path.endsWith('/document')) {
        if (replaceOnDocument) membership = id(901);
        return jsonFixture({
          exposureId: id(400),
          assetId: chosen.assetId,
          assetRevision: chosen.assetRevision,
          document: boundDocument,
          ...(earlierParts === undefined ? {} : { earlierParts }),
        });
      }
      if (path === '/v1/media/grants') {
        if (replaceOnDocument) membership = id(901);
        return jsonFixture({
          document: {
            schemaVersion: 'reel-document.v1',
            assetId: chosen.assetId,
            revision: chosen.assetRevision,
            title: 'Kept CI fixture',
            summary: 'Fixture only',
            language: 'en',
            truthLabel: 'generated',
            fixture: true,
            captions: 'burned_in',
            mediaKey: `sha256/aa/${'a'.repeat(64)}.mp4`,
            durationMs: 20000,
            width: 1080,
            height: 1920,
          },
          path: '/media/fixture',
          expiresAt: '2099-10-22T00:00:00.000Z',
        });
      }
      if (path.endsWith('/observations/batch'))
        return jsonFixture({ accepted: 0, duplicates: 0, rejected: 0, revision: 1 });
      throw new Error('Unexpected fixture path');
    },
  });
  const session = createEncounterSession(scope, () => id(++next));
  return {
    scope,
    session,
    chosen,
    calls,
    snapshot,
    unavailableSaved: (value: { assetId: string; assetRevision: number }) => {
      unavailableSaved = { assetId: value.assetId, assetRevision: value.assetRevision };
    },
    setMembership: (value: string) => {
      membership = value;
    },
    replaceOnDocument: () => {
      replaceOnDocument = true;
    },
    gateRead: (gate: Promise<void>) => {
      readGate = gate;
    },
    setBlock: (value: string) => {
      block = value;
      position = { kind: 'scroll', blockId: block, offsetWithinBlock: 37.5 };
    },
  };
}
describe('explicit mounted Keep return and measured checkpoint', () => {
  it.each(['reel', 'scroll'] as const)(
    'restores exact %s only after membership recheck; detail/restore adds no observation or set',
    async (kind) => {
      const f = keptFixture(kind);
      try {
        f.session.setForeground(true);
        expect(f.session.openKept(f.chosen, 'resume', f.snapshot())).toBe(true);
        await waitFor(() => expect(f.session.getState().phase).toBe('active'));
        const e = f.session.getState().entry!;
        expect(e.keepOrigin).toBe(true);
        expect(e.started).toBe(false);
        if (kind === 'reel')
          expect(e.position).toEqual({ kind: 'reel', positionMs: 12345.5, playing: false, muted: false });
        else
          expect(e.position).toEqual({
            kind: 'scroll',
            value: {
              assetId: f.chosen.assetId,
              revision: f.chosen.assetRevision,
              blockId: sampleScroll.paragraphs[0]!.id,
              offsetWithinBlock: 37.5,
            },
          });
        expect(f.calls.filter((c) => c.path.endsWith('/keep/read')).length).toBeGreaterThanOrEqual(2);
        expect(f.calls.filter((c) => c.path.endsWith('/keep/place') || c.path.includes('/observations/'))).toHaveLength(
          0,
        );
      } finally {
        f.scope.end();
      }
    },
  );
  it('blocks a replaced membership after activation and top cannot bypass the displayed membership', async () => {
    const f = keptFixture();
    const expected = f.snapshot();
    f.replaceOnDocument();
    try {
      f.session.setForeground(true);
      f.session.openKept(f.chosen, 'resume', expected);
      await waitFor(() => expect(f.session.getState().phase).toBe('keep_blocked'));
      expect(f.session.getState().entry).toBeUndefined();
      expect(f.calls.filter((c) => c.path.includes('/observations/'))).toHaveLength(0);
      const readsBeforeTop = f.calls.filter((c) => c.path.endsWith('/keep/read')).length;
      f.session.startKeepFromTop();
      await waitFor(() =>
        expect(f.calls.filter((c) => c.path.endsWith('/keep/read')).length).toBeGreaterThan(readsBeforeTop),
      );
      await waitFor(() => expect(f.session.getState().phase).toBe('keep_blocked'));
      expect(f.session.getState().entry).toBeUndefined();
      expect(f.calls.filter((c) => c.path.endsWith('/open'))).toHaveLength(1);
      expect(f.calls.filter((c) => c.path.endsWith('/activate'))).toHaveLength(1);
      expect(f.calls.filter((c) => c.path.endsWith('/keep/place'))).toHaveLength(0);
    } finally {
      f.scope.end();
    }
  });
  it.each(['resume', 'top'] as const)('refuses selected A→B before a %s return issues Open', async (mode) => {
    const f = keptFixture();
    const expected = f.snapshot();
    try {
      f.setMembership(id(901));
      f.session.setForeground(true);
      expect(f.session.openKept(f.chosen, mode, mode === 'resume' ? expected : undefined, expected.entry)).toBe(true);
      await waitFor(() => expect(f.session.getState().phase).toBe('keep_blocked'));
      expect(f.calls.every((c) => c.path.endsWith('/keep/read'))).toBe(true);
      expect(f.session.getState().entry).toBeUndefined();
    } finally {
      f.scope.end();
    }
  });
  it('explicit updated TOP verifies unavailable old A, opens the chosen new revision and inherits no place', async () => {
    const f = keptFixture();
    const old = { assetId: f.chosen.assetId, assetRevision: 1, savedEntryId: id(900) };
    f.unavailableSaved(old);
    try {
      f.session.setForeground(true);
      expect(f.session.openKept(f.chosen, 'top', undefined, old)).toBe(true);
      await waitFor(() => expect(f.session.getState().phase).toBe('active'));
      expect(f.calls.find((c) => c.path.endsWith('/open'))?.body.target).toEqual({
        kind: 'return',
        assetId: old.assetId,
        assetRevision: f.chosen.assetRevision,
      });
      expect(f.calls.filter((c) => c.path.endsWith('/activate'))).toHaveLength(1);
      expect(f.session.getState().entry?.position).toEqual({
        kind: 'reel',
        positionMs: 0,
        playing: false,
        muted: false,
      });
      expect(
        f.calls
          .filter((c) => c.path.endsWith('/keep/read'))
          .every((c) => JSON.stringify(c.body.target) === JSON.stringify({ assetId: old.assetId, assetRevision: 1 })),
      ).toBe(true);
      expect(f.calls.some((c) => c.path.endsWith('/keep/place') || c.path.includes('/observations/'))).toBe(false);
    } finally {
      f.scope.end();
    }
  });
  it('opens a kept Scroll from its top at the cover, which is before every paragraph', async () => {
    const f = keptFixture('scroll');
    try {
      f.session.setForeground(true);
      f.session.openKept(f.chosen, 'top', f.snapshot());
      await waitFor(() => expect(f.session.getState().phase).toBe('active'));
      expect(f.session.getState().entry?.position).toBeUndefined();
      expect(f.calls.some((c) => c.path.endsWith('/keep/place'))).toBe(false);
    } finally {
      f.scope.end();
    }
  });
  it('explicit updated TOP still refuses replacement B at the unavailable old ref before Open', async () => {
    const f = keptFixture();
    const old = { assetId: f.chosen.assetId, assetRevision: 1, savedEntryId: id(900) };
    f.unavailableSaved(old);
    f.setMembership(id(901));
    try {
      f.session.setForeground(true);
      expect(f.session.openKept(f.chosen, 'top', undefined, old)).toBe(true);
      await waitFor(() => expect(f.session.getState().phase).toBe('keep_blocked'));
      expect(f.calls.every((c) => c.path.endsWith('/keep/read'))).toBe(true);
      expect(f.session.getState().entry).toBeUndefined();
    } finally {
      f.scope.end();
    }
  });
  it('Explore removal binds the displayed authoritative A and refuses a fresh replacement B', async () => {
    const f = keptFixture();
    try {
      f.session.setForeground(true);
      f.session.openKept(f.chosen, 'top');
      await waitFor(() => expect(f.session.getState().phase).toBe('active'));
      f.session.bindSurface(f.session.getState().entry!, {
        capture: () => ({ kind: 'reel', positionMs: 0, playing: false, muted: false }),
        pause: jest.fn(),
      });
      await waitFor(() => expect(f.session.getState().keepPlace?.snapshot?.status).toBe('available'));
      expect(f.session.getState().keepPlace?.snapshot).toMatchObject({ entry: { savedEntryId: id(900) } });
      f.setMembership(id(901));
      f.session.act('unsave');
      await waitFor(() => expect(f.session.getState().removal?.status).toBe('unavailable'));
      expect(f.calls.some((c) => c.path.endsWith('/keep/remove') || c.path === '/v1/actions')).toBe(false);
      expect(f.session.getState().removal).toMatchObject({ item: { savedEntryId: id(900) } });
    } finally {
      f.scope.end();
    }
  });
  it('writes only a deliberately captured actual surface, keeps fractions, and requires a new read after ACK', async () => {
    const f = keptFixture();
    try {
      f.session.setForeground(true);
      f.session.openKept(f.chosen, 'top');
      await waitFor(() => expect(f.session.getState().phase).toBe('active'));
      await f.session.keepThisPlace();
      expect(f.calls.filter((c) => c.path.endsWith('/keep/place'))).toHaveLength(0);
      const entry = f.session.getState().entry!;
      f.session.bindSurface(entry, {
        capture: () => ({ kind: 'reel', positionMs: 31.25, playing: false, muted: false }),
        pause: jest.fn(),
      });
      await f.session.keepThisPlace();
      await waitFor(() => expect(f.session.getState().keepPlace?.write).toBe('idle'));
      const writes = f.calls.filter((c) => c.path.endsWith('/keep/place'));
      expect(writes).toHaveLength(1);
      expect(writes[0]!.body.position).toEqual({ kind: 'reel', positionMs: 31.25 });
      expect((writes[0]!.body.entry as { savedEntryId: string }).savedEntryId).toBe(f.snapshot().entry.savedEntryId);
      expect(f.calls.at(-1)?.path).toMatch(/keep\/read$/);
      f.session.park(entry);
      f.session.setForeground(false);
      expect(f.calls.filter((c) => c.path.endsWith('/keep/place'))).toHaveLength(1);
    } finally {
      f.scope.end();
    }
  });
  it.each(['reel', 'scroll'] as const)(
    'automatically captures actual %s on background and never uploads restored state',
    async (kind) => {
      const f = keptFixture(kind);
      try {
        f.session.setForeground(true);
        f.session.openKept(f.chosen, 'top');
        await waitFor(() => expect(f.session.getState().phase).toBe('active'));
        const entry = f.session.getState().entry!;
        const capture =
          kind === 'reel'
            ? { kind: 'reel' as const, positionMs: 321.25, playing: false, muted: false }
            : {
                kind: 'scroll' as const,
                value: {
                  assetId: entry.offer.assetId,
                  revision: entry.offer.assetRevision,
                  blockId: sampleScroll.paragraphs[0]!.id,
                  offsetWithinBlock: 63.5,
                },
              };
        f.session.bindSurface(entry, { capture: () => capture, pause: jest.fn() });
        await waitFor(() => expect(f.session.getState().keepPlace?.status).toBe('ready'));
        expect(f.calls.filter((c) => c.path.endsWith('/keep/place'))).toHaveLength(0);
        f.session.setForeground(false);
        await waitFor(() => expect(f.calls.filter((c) => c.path.endsWith('/keep/place'))).toHaveLength(1));
        const sent = f.calls.find((c) => c.path.endsWith('/keep/place'))!.body;
        expect(sent.entry).toEqual(f.snapshot().entry);
        expect(sent.position).toEqual(
          kind === 'reel'
            ? { kind, positionMs: 321.25 }
            : { kind, blockId: sampleScroll.paragraphs[0]!.id, offsetWithinBlock: 63.5 },
        );
        await waitFor(() => expect(f.calls.at(-1)?.path).toMatch(/keep\/read$/));
        expect(f.session.getState().keepPlace).toBeUndefined();
        expect(f.calls.filter((c) => c.path.includes('/observations/'))).toHaveLength(0);
      } finally {
        f.scope.end();
      }
    },
  );

  it('discards a late abort-ignoring restore read when the account scope ends', async () => {
    const f = keptFixture();
    let release!: () => void;
    f.gateRead(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    f.session.setForeground(true);
    f.session.openKept(f.chosen, 'resume', f.snapshot());
    await waitFor(() => expect(f.calls.some((c) => c.path.endsWith('/keep/read'))).toBe(true));
    f.scope.end();
    release();
    await waitFor(() => expect(f.session.getState().phase).toBe('revoked'));
    expect(f.session.getState().entry).toBeUndefined();
    expect(f.calls.filter((c) => c.path.endsWith('/activate'))).toHaveLength(0);
  });
});

/** Two distinct authored Reel targets over the real Keep session. No backend/decoded media. */
function historyKeepFixture() {
  let next = 6000;
  let selected = 0;
  let gate: { target: number; promise: Promise<void> } | undefined;
  const revisions = [1, 1];
  const positions = [0, 0];
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const offers = [0, 1].map((n) => ({ ...offer(n), relation: { kind: 'return' as const } }));
  const snapshot = (n: number): AvailableKeep => ({
    version: 'keep-place.v1',
    scope: { accountId: id(3), privacyEpoch: 1 },
    target: { assetId: offers[n]!.assetId, assetRevision: 2 },
    status: 'available',
    entry: { assetId: offers[n]!.assetId, assetRevision: 2, savedEntryId: id(900 + n) },
    place: { status: 'set', placeRevision: revisions[n]!, position: { kind: 'reel', positionMs: positions[n]! } },
  });
  const scope = createAccountScope({
    account: { accountId: id(3), universeId: id(4), privacyEpoch: 1, email: 'history@fixture.test' },
    baseUrl: 'https://fixture.test',
    authorization: () => undefined,
    store: memoryStore(),
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      // Explicit current-policy HTTP fixture; independent of the encounter/Keep command log.
      if (path === '/v1/privacy/recording/read')
        return request
          .clone()
          .json()
          .then((input: { readId: string; target: unknown }) => {
            const claim = request.headers.get('x-ks-scope')!.split(':');
            return new Response(
              JSON.stringify({
                version: 'recording-policy.v1',
                ...input,
                scope: { accountId: claim[0], privacyEpoch: Number(claim[1]) },
                revision: 0,
                policy: { on: true, generation: 1 },
              }),
              { headers: { 'content-type': 'application/json' } },
            );
          });
      const body = request.method === 'POST' ? ((await request.json()) as Record<string, unknown>) : {};
      calls.push({ path, body });
      if (path.endsWith('/keep/read')) {
        const n = offers.findIndex((v) => v.assetId === (body.target as { assetId: string }).assetId);
        const result = snapshot(n);
        // Deliberately ignores abort; the controller must discard this old target's response.
        if (gate?.target === n) await gate.promise;
        return jsonFixture(result);
      }
      if (path.endsWith('/keep/place')) {
        const b = body as unknown as SetKeepPlace;
        const n = offers.findIndex((v) => v.assetId === b.entry.assetId);
        revisions[n] = b.expectedPlaceRevision + 1;
        if (b.position.kind === 'reel') positions[n] = b.position.positionMs;
        return jsonFixture({
          version: 'keep-place.v1',
          scope: snapshot(n).scope,
          commandId: b.commandId,
          recordedAt: '2026-10-22T00:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'keep.place.set',
          entry: b.entry,
          basePlaceRevision: b.expectedPlaceRevision,
          acceptedPlaceRevision: revisions[n],
        });
      }
      if (path.endsWith('/open')) {
        selected = offers.findIndex((v) => v.assetId === (body.target as { assetId: string }).assetId);
        return jsonFixture({
          commandId: body.commandId,
          sessionId: id(1),
          intentRevision: 1,
          revision: 1,
          decisionId: id(2),
          replayed: false,
          status: 'ready',
          offer: offers[selected],
          bufferedOffers: [],
        });
      }
      if (path.endsWith('/activate'))
        return jsonFixture({
          commandId: body.commandId,
          sessionId: id(1),
          intentRevision: 1,
          offerId: offers[selected]!.offerId,
          exposureId: id(400 + selected),
          assetId: offers[selected]!.assetId,
          assetRevision: 2,
          kind: 'reel',
          activatedAt: '2026-10-22T00:00:00.000Z',
          revision: 1,
          replayed: false,
        });
      if (path.endsWith('/context')) {
        const n = Number(path.split('/').at(-2)!.slice(-12)) - 400;
        return jsonFixture({
          exposureId: id(400 + n),
          assetId: offers[n]!.assetId,
          assetRevision: 2,
          revision: 1,
          session: { sessionId: id(1), intentRevision: 1 },
          actions: { saved: true, liked: false, hidden: false },
          variants: [],
          continuations: {
            seriesNext: { status: 'unavailable', reason: 'series_boundary' },
            seriesPrevious: { status: 'unavailable', reason: 'series_boundary' },
            related: { status: 'unavailable', reason: 'no_related_ready' },
          },
        });
      }
      if (path === '/v1/media/grants')
        return jsonFixture({
          document: {
            schemaVersion: 'reel-document.v1',
            assetId: offers[selected]!.assetId,
            revision: 2,
            title: 'History fixture',
            summary: 'Authored fixture only',
            language: 'en',
            truthLabel: 'generated',
            fixture: true,
            captions: 'burned_in',
            mediaKey: `sha256/aa/${'a'.repeat(64)}.mp4`,
            durationMs: 20000,
            width: 1080,
            height: 1920,
          },
          path: '/media/fixture',
          expiresAt: '2099-10-22T00:00:00.000Z',
        });
      throw new Error('Unexpected history fixture path');
    },
  });
  const session = createEncounterSession(scope, () => id(++next));
  const open = async (n: number) => {
    expect(session.openKept(offers[n]!, 'top')).toBe(true);
    await waitFor(() => expect(session.getState().phase).toBe('active'));
    return session.getState().entry!;
  };
  return {
    scope,
    session,
    calls,
    offers,
    open,
    gateRead: (target: number, promise: Promise<void>) => {
      gate = { target, promise };
    },
  };
}
describe('checkpoint ownership across retained history transitions', () => {
  it.each(['back', 'restore'] as const)('%s releases B before A can capture a Reel position', async (mode) => {
    const f = historyKeepFixture();
    try {
      f.session.setForeground(true);
      const a = await f.open(0);
      const b = await f.open(1);
      f.session.bindSurface(b, {
        capture: () => ({ kind: 'reel', positionMs: 222.5, playing: false, muted: false }),
        pause: jest.fn(),
      });
      await f.session.keepThisPlace();
      await waitFor(() => expect(f.session.getState().keepPlace?.write).toBe('idle'));
      if (mode === 'back') expect(f.session.back()).toBe(true);
      else f.session.restore(a.exposureId);
      expect(f.session.getState().entry).toBe(a);
      expect(f.session.getState().keepPlace).toBeUndefined();
      // Old renderer cleanup occurs after history already selected A.
      f.session.park(b);
      f.session.bindSurface(a, {
        capture: () => ({ kind: 'reel', positionMs: 111.25, playing: false, muted: false }),
        pause: jest.fn(),
      });
      await f.session.keepThisPlace();
      await waitFor(() => expect(f.session.getState().keepPlace?.write).toBe('idle'));
      const writes = f.calls.filter((v) => v.path.endsWith('/keep/place')).map((v) => v.body);
      expect(writes).toHaveLength(2);
      expect(writes.map((v) => v.entry)).toEqual([
        { assetId: f.offers[1]!.assetId, assetRevision: 2, savedEntryId: id(901) },
        { assetId: f.offers[0]!.assetId, assetRevision: 2, savedEntryId: id(900) },
      ]);
      expect(writes.map((v) => v.position)).toEqual([
        { kind: 'reel', positionMs: 222.5 },
        { kind: 'reel', positionMs: 111.25 },
      ]);
    } finally {
      f.scope.end();
    }
  });
  it.each(['back', 'restore'] as const)(
    '%s fences an abort-ignoring pending B read and never writes its capture',
    async (mode) => {
      const f = historyKeepFixture();
      let release!: () => void;
      let pending: Promise<void> | undefined;
      try {
        f.session.setForeground(true);
        const a = await f.open(0);
        const b = await f.open(1);
        f.gateRead(
          1,
          new Promise<void>((resolve) => {
            release = resolve;
          }),
        );
        f.session.bindSurface(b, {
          capture: () => ({ kind: 'reel', positionMs: 222.5, playing: false, muted: false }),
          pause: jest.fn(),
        });
        pending = f.session.keepThisPlace();
        await waitFor(() =>
          expect(
            f.calls.some(
              (v) =>
                v.path.endsWith('/keep/read') && (v.body.target as { assetId: string }).assetId === b.offer.assetId,
            ),
          ).toBe(true),
        );
        if (mode === 'back') expect(f.session.back()).toBe(true);
        else f.session.restore(a.exposureId);
        expect(f.session.getState().entry).toBe(a);
        expect(f.session.getState().keepPlace).toBeUndefined();
        expect(f.session.retryKeep()).toBe(false);
        f.session.park(b);
        f.session.bindSurface(a, {
          capture: () => ({ kind: 'reel', positionMs: 111.25, playing: false, muted: false }),
          pause: jest.fn(),
        });
        await f.session.keepThisPlace();
        release();
        await waitFor(() => expect(f.session.getState().keepPlace?.write).toBe('idle'));
        const writes = f.calls.filter((v) => v.path.endsWith('/keep/place')).map((v) => v.body);
        expect(writes).toHaveLength(1);
        expect(writes[0]!.entry).toEqual({ assetId: a.offer.assetId, assetRevision: 2, savedEntryId: id(900) });
        expect(writes[0]!.position).toEqual({ kind: 'reel', positionMs: 111.25 });
        expect(f.session.getState().keepPlace?.snapshot?.target.assetId).toBe(a.offer.assetId);
      } finally {
        release?.();
        f.scope.end();
        await pending;
      }
    },
  );
});

function regionEncounter(spec: OfferSpec = 'reel') {
  const h = harness(),
    calls: RegionEncounterOpenRequest[] = [];
  let failure: 'unknown' | 'authority' | undefined,
    wrong: 'asset' | 'target' | 'scope' | 'capabilities' | 'session' | undefined;
  // The region's offer is served through the harness so activation answers for its kind.
  const first = h.serve(0, spec);
  const card: AvailableRegionPreview = {
    version: 'region-encounter-preview.v1',
    readId: id(700),
    target: { kind: 'region', regionId: id(701), expectedObjectRevision: 1, expectedGeographyRevision: 3 },
    scope: { universeId: h.scope.account.universeId, privacyEpoch: 1, personalWatermark: 0 },
    capabilities: ENCOUNTER_CAPABILITIES,
    recordedAt: '2026-10-22T00:00:00.000Z',
    geographyRevision: 3,
    status: 'available',
    encounter: { assetId: first.assetId, assetRevision: first.assetRevision, metadata: first.metadata },
  };
  const regionApi = createApiClient({
    baseUrl: 'https://region.fixture.test',
    fetch: async (request) => {
      const input = (await request.json()) as RegionEncounterOpenRequest;
      calls.push(input);
      if (failure === 'unknown') throw new TypeError('CI unknown send');
      if (failure === 'authority')
        return new Response(JSON.stringify(problemDetails('UNAUTHENTICATED')), {
          status: 401,
          headers: { 'content-type': 'application/problem+json' },
        });
      return new Response(
        JSON.stringify({
          version: input.version,
          target: wrong === 'target' ? { ...input.target, regionId: id(999) } : input.target,
          expectedEncounter: input.expectedEncounter,
          capabilities:
            wrong === 'capabilities' ? { documentSchemas: ['reel-document.v1'], blocks: {} } : input.capabilities,
          universeId: wrong === 'scope' ? id(999) : h.scope.account.universeId,
          privacyEpoch: 1,
          outcome: {
            commandId: input.commandId,
            sessionId: wrong === 'session' ? id(999) : id(1),
            intentRevision: 1,
            revision: 1,
            decisionId: first.decisionId,
            replayed: false,
            status: 'ready',
            offer: wrong === 'asset' ? offer(1) : first,
            bufferedOffers: [],
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    },
  });
  // Region transport is authored here; all real activation/context/media/recording uses existing fixture transport.
  const experience = new Proxy(h.scope.api.experience, {
    get: (target, key) =>
      key === 'openRegionEncounter' ? regionApi.experience.openRegionEncounter : (Reflect.get(target, key) as unknown),
  });
  const scope: AccountScope = {
    ...h.scope,
    get active() {
      return h.scope.active;
    },
    api: new Proxy(h.scope.api, {
      get: (target, key) => (key === 'experience' ? experience : (Reflect.get(target, key) as unknown)),
    }),
  };
  let sequence = 800;
  return {
    ...h,
    session: createEncounterSession(scope, () => id(sequence++)),
    card,
    regionCalls: calls,
    fail: (value: typeof failure) => {
      failure = value;
    },
    wrong: (value: typeof wrong) => {
      wrong = value;
    },
  };
}
it('region Open enters the existing activation/recorder engine; map Back captures actual media place and makes no new encounter', async () => {
  const h = regionEncounter();
  let returned = 0;
  expect(
    h.session.openRegion(h.card, 'Deployment · Inference', () => {
      returned++;
    }),
  ).toBe(true);
  await waitFor(() => expect(h.session.getState().phase).toBe('ready_offer'));
  expect(commands(h, '/activate')).toHaveLength(0);
  h.session.setForeground(true);
  await waitFor(() => expect(h.session.getState().phase).toBe('active'));
  const entry = h.session.getState().entry!;
  h.session.mount(entry);
  const pause = jest.fn();
  h.session.bindSurface(entry, {
    capture: () => ({ kind: 'reel', positionMs: 9876.125, playing: true, muted: false }),
    pause,
  });
  const suspend = jest.spyOn(entry.recorder, 'suspend');
  const before = h.calls.length;
  // U04: the encounter a region card opened says where it came from, until the person has gone back.
  expect(h.session.regionOriginOf(entry)).toBe('Deployment · Inference');
  expect(h.session.canBack()).toBe(true);
  expect(h.session.back()).toBe(true);
  expect(returned).toBe(1);
  expect(h.session.regionOriginOf(entry)).toBeUndefined();
  expect(pause).toHaveBeenCalledTimes(1);
  expect(suspend).toHaveBeenCalledTimes(1);
  expect(entry.position).toEqual({ kind: 'reel', positionMs: 9876.125, playing: true, muted: false });
  expect(h.calls).toHaveLength(before);
  expect(h.session.getState().entry?.recorder).toBe(entry.recorder);
  expect(Object.keys(h.regionCalls[0]!).sort()).toEqual([
    'capabilities',
    'commandId',
    'expectedEncounter',
    'recordingGeneration',
    'target',
    'version',
  ]);
  expect(h.regionCalls[0]!.expectedEncounter).toEqual({ assetId: h.card.encounter.assetId, assetRevision: 2 });
  h.scope.end();
  expect(h.session.back()).toBe(false);
  expect(h.session.getState().entry).toBeUndefined();
});
it('unknown region command retains exact A through an auth refusal, never auto-retries on focus and never adopts displayed B', async () => {
  const h = regionEncounter();
  h.fail('unknown');
  h.session.openRegion(h.card, 'Deployment · Inference', () => undefined);
  await waitFor(() => expect(h.session.getState().phase).toBe('offline'));
  h.session.setForeground(true);
  await Promise.resolve();
  expect(h.regionCalls).toHaveLength(1);
  h.fail('authority');
  h.session.retry();
  await waitFor(() => expect(h.session.getState().phase).toBe('error'));
  expect(h.regionCalls).toHaveLength(2);
  expect(h.regionCalls[1]).toEqual(h.regionCalls[0]);
  expect(
    h.session.openRegion(
      { ...h.card, encounter: { ...h.card.encounter, assetId: offer(1).assetId } },
      'Deployment · Inference',
      () => undefined,
    ),
  ).toBe(false);
  h.fail(undefined);
  h.session.retry();
  await waitFor(() => expect(h.session.getState().phase).toBe('active'));
  expect(h.regionCalls).toHaveLength(3);
  expect(h.regionCalls[2]).toEqual(h.regionCalls[0]);
  expect(h.session.getState().entry?.offer.assetId).toBe(h.card.encounter.assetId);
  expect(commands(h, '/activate')).toHaveLength(1);
  h.scope.end();
});
it.each(['asset', 'target', 'scope', 'capabilities'] as const)(
  'refuses a structurally plausible wrong region %s response before activation',
  async (wrong) => {
    const h = regionEncounter();
    h.wrong(wrong);
    h.session.setForeground(true);
    h.session.openRegion(h.card, 'Deployment · Inference', () => undefined);
    await waitFor(() => expect(h.session.getState().phase).toBe('offline'));
    expect(commands(h, '/activate')).toHaveLength(0);
    expect(h.session.getState().entry).toBeUndefined();
    h.session.retry();
    await waitFor(() => expect(h.regionCalls).toHaveLength(2));
    expect(h.regionCalls[1]).toEqual(h.regionCalls[0]);
    h.scope.end();
  },
);
it('binds an existing region intent to the supplied session and retains its exact command on retry', async () => {
  const h = regionEncounter();
  try {
    await ready(h);
    const previous = h.session.getState().entry!;
    const activations = commands(h, '/activate').length;
    h.wrong('session');
    expect(h.session.openRegion(h.card, 'Deployment · Inference', () => undefined)).toBe(true);
    await waitFor(() => expect(h.session.getState().phase).toBe('offline'));
    expect(h.regionCalls[0]!.session).toEqual({ sessionId: id(1), expectedIntentRevision: 1 });
    expect(commands(h, '/activate')).toHaveLength(activations);
    expect(h.session.getState().entry).toBe(previous);
    h.session.retry();
    await waitFor(() => expect(h.regionCalls).toHaveLength(2));
    expect(h.regionCalls[1]).toEqual(h.regionCalls[0]);
    expect(commands(h, '/activate')).toHaveLength(activations);
    await waitFor(() => expect(h.session.getState().phase).toBe('offline'));
    h.wrong(undefined);
    h.session.retry();
    await waitFor(() => expect(h.session.getState().phase).toBe('active'));
    expect(h.regionCalls[2]).toEqual(h.regionCalls[0]);
    expect(commands(h, '/activate')).toHaveLength(activations + 1);
    expect(h.session.getState().entry?.sessionId).toBe(id(1));
  } finally {
    h.scope.end();
  }
});
it('still returns to the map after the original region entry is evicted from bounded encounter history', async () => {
  const h = regionEncounter();
  let returned = 0;
  h.session.setForeground(true);
  h.session.openRegion(h.card, 'Deployment · Inference', () => {
    returned++;
  });
  await waitFor(() => expect(h.session.getState().phase).toBe('active'));
  const original = h.session.getState().entry!;
  for (let n = 0; n < 21; n++) {
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitFor(() => expect(h.session.getState().phase).toBe('active'));
  }
  expect(original.disposed).toBe(true);
  expect(h.session.getState().trail).toHaveLength(20);
  const before = h.calls.length;
  for (let n = 0; n < 20; n++) expect(h.session.back()).toBe(true);
  expect(returned).toBe(1);
  expect(h.session.canBack()).toBe(false);
  expect(h.calls).toHaveLength(before);
  h.scope.end();
});

it('retains original producer/activation/action bodies and leaves an old offer playback-only after Resume (CI fixture)', async () => {
  const h = harness();
  try {
    h.session.open({ kind: 'discover' });
    await waitFor(() => expect(h.session.getState().phase).toBe('ready_offer'));
    expect(commands(h, '/open')[0]?.body.recordingGeneration).toBe(1);
    h.setRecordingGeneration(3);
    await h.scope.recording!.refresh();
    h.session.setForeground(true);
    await waitFor(() => expect(h.session.getState().phase).toBe('active'));
    const old = h.session.getState().entry!;
    expect(commands(h, '/activate')[0]?.body.recordingGeneration).toBe(3);
    if (old.kind !== 'reel') throw new Error('fixture Reel expected');
    old.recorder.sample({
      positionMs: 0,
      monotonicMs: performance.now(),
      playing: true,
      visible: true,
      buffering: false,
    });
    old.recorder.sample({
      positionMs: 500,
      monotonicMs: performance.now() + 500,
      playing: true,
      visible: true,
      buffering: false,
    });
    old.recorder.flush();
    expect(h.batches).toEqual([]);
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitFor(() => expect(commands(h, '/activate')).toHaveLength(2));
    await waitFor(() => expect(h.session.getState().phase).toBe('active'));
    const fresh = h.session.getState().entry!;
    expect(commands(h, '/navigate')[0]?.body.recordingGeneration).toBe(3);
    expect(fresh.recorder.sessionId).toBe(commands(h, '/activate')[1]?.body.commandId);
    h.setRecordingGeneration(4);
    await h.scope.recording!.refresh();
    h.setActionFailure(true);
    h.session.act('save');
    await waitFor(() => expect(h.session.getState().actionFailed).toBe(true));
    h.setRecordingGeneration(5);
    await h.scope.recording!.refresh();
    h.setActionFailure(false);
    h.session.retryAction();
    await waitFor(() => expect(h.session.getState().actionFailed).toBe(false));
    const saves = commands(h, '/actions');
    expect(saves[0]?.body.recordingGeneration).toBe(4);
    expect(saves[1]?.body).toEqual(saves[0]?.body);
    expect(
      h.session.open({ kind: 'return', assetId: fresh.offer.assetId, assetRevision: fresh.offer.assetRevision }),
    ).toBe(true);
    await waitFor(() => expect(commands(h, '/open')).toHaveLength(2));
    expect(commands(h, '/open')[1]?.body.recordingGeneration).toBe(5);
  } finally {
    h.scope.end();
  }
});

describe('A move to a new subject names the format the person is in (D-132)', () => {
  it('sends scroll from a Scroll, so Next stays a Scroll while one is left', async () => {
    const f = keptFixture('scroll');
    try {
      f.session.setForeground(true);
      f.session.open({ kind: 'discover' });
      await waitFor(() => expect(f.session.getState().phase).toBe('active'));
      f.session.navigate({ mode: 'vertical', direction: 'next' });
      // The fixture has no navigate endpoint; the request it records is what this test is about.
      await waitFor(() => expect(f.calls.some((call) => call.path.endsWith('/navigate'))).toBe(true));
      expect(f.calls.find((call) => call.path.endsWith('/navigate'))!.body.intent).toEqual({
        mode: 'vertical',
        direction: 'next',
        format: 'scroll',
      });
    } finally {
      f.scope.end();
    }
  });
});

describe('Where the parts of earlier revisions of an Explore Scroll went', () => {
  it.each([[[{ partId: 'beat-7', paragraphId: 'p3' }]], [undefined]])(
    'is carried from the served document to the opened Scroll (%j)',
    async (parts) => {
      const f = keptFixture('scroll', parts);
      try {
        f.session.setForeground(true);
        f.session.open({ kind: 'discover' });
        await waitFor(() => expect(f.session.getState().phase).toBe('active'));
        const entry = f.session.getState().entry!;
        if (entry.kind !== 'scroll') throw new Error('Scroll fixture expected');
        expect(entry.scroll.earlierParts).toEqual(parts);
      } finally {
        f.scope.end();
      }
    },
  );
});

describe('covers in Explore (#747)', () => {
  const COVERS: OfferSpec[] = ['cover', 'cover', 'cover'];
  const live: ReturnType<typeof harness>[] = [];
  afterEach(() => {
    jest.restoreAllMocks();
    for (const h of live.splice(0)) h.scope.end();
  });
  /** A fresh session over the fixture, every outcome carrying three Scroll covers. */
  function coverHarness(specs: OfferSpec[] = COVERS) {
    const h = harness();
    live.push(h);
    h.setOffers(specs);
    h.session.setForeground(true);
    return h;
  }
  /** The first open of a session with nothing before it: the hand of covers it deals. */
  async function dealt(h: ReturnType<typeof harness>) {
    h.session.open({ kind: 'discover' });
    await waitForPhase(h.session, 'covers');
    return h.session.getState().covers!;
  }
  /** An entry on screen (a Reel by default) to deal covers over; the hand after it is of `COVERS`. */
  async function activeThenCovers(first: OfferSpec = 'reel') {
    const h = coverHarness([first]);
    const entry = await ready(h);
    h.setOffers(COVERS);
    return { h, entry };
  }
  const phasesOf = (h: ReturnType<typeof harness>) => {
    const phases: string[] = [];
    h.session.subscribe(() => phases.push(h.session.getState().phase));
    return phases;
  };
  const fifteenMinutesLater = () => {
    const real = Date.now;
    jest.spyOn(Date, 'now').mockImplementation(() => real() + 15 * 60_000);
  };

  it('deals the Scroll offers as covers and activates nothing until one is opened', async () => {
    const h = coverHarness();
    const hand = await dealt(h);
    expect(hand.offers.map((cover) => cover.offerId)).toEqual([
      offer(0, 'cover').offerId,
      offer(10, 'cover').offerId,
      offer(11, 'cover').offerId,
    ]);
    expect(hand.index).toBe(0);
    expect(hand.origin).toBeUndefined();
    expect(hand.offers[0]!.cover).toEqual(sampleCover);
    expect(h.session.getState().entry).toBeUndefined();
    expect(commands(h, '/open')).toHaveLength(1);
    expect(commands(h, '/activate')).toHaveLength(0);
    // Leaving the app and coming back with the hand fresh deals nothing new.
    h.session.setForeground(false);
    h.session.setForeground(true);
    expect(commands(h, '/open')).toHaveLength(1);
    expect(h.session.getState().covers).toBe(hand);
  });

  it('opens exactly the cover on screen and records it under the generation the hand was dealt with', async () => {
    const h = coverHarness();
    h.setRecordingGeneration(3);
    await h.scope.recording!.refresh();
    const hand = await dealt(h);
    expect(commands(h, '/open')[0]!.body.recordingGeneration).toBe(3);
    expect(h.session.nextCover()).toBe(true);
    expect(commands(h, '/activate')).toHaveLength(0);
    expect(h.session.openCover()).toBe(true);
    await waitForPhase(h.session, 'active');
    expect(commands(h, '/activate')).toHaveLength(1);
    const activation = commands(h, '/activate')[0]!.body;
    expect((activation.target as { offerId: string }).offerId).toBe(hand.offers[1]!.offerId);
    expect(activation.recordingGeneration).toBe(3);
    const entry = h.session.getState().entry!;
    if (entry.kind !== 'scroll') throw new Error('Scroll fixture expected');
    expect(entry.offer.offerId).toBe(hand.offers[1]!.offerId);
    expect(entry.fromCover).toEqual({ handId: hand.id, index: 1 });
    expect(entry.scroll.recordingGeneration).toBe(3);
    expect(entry.scroll.recordingSessionId).toBe(activation.commandId);
    expect(h.session.getState().covers).toBeUndefined();
    expect(commands(h, '/open')).toHaveLength(1);
  });

  it('opens a cover playback-only when the recording policy moved after the hand was dealt', async () => {
    const h = coverHarness();
    h.setRecordingGeneration(3);
    await h.scope.recording!.refresh();
    await dealt(h);
    h.setRecordingGeneration(5);
    await h.scope.recording!.refresh();
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const entry = h.session.getState().entry!;
    if (entry.kind !== 'scroll') throw new Error('Scroll fixture expected');
    expect(commands(h, '/activate')[0]!.body.recordingGeneration).toBe(5);
    expect(entry.scroll.recordingGeneration).toBeUndefined();
  });

  it('keeps only the Scroll offers that carry a cover in the hand, in the server order', async () => {
    const h = coverHarness(['cover', 'reel', 'cover']);
    const hand = await dealt(h);
    expect(hand.offers.map((cover) => cover.offerId)).toEqual([offer(0, 'cover').offerId, offer(11, 'cover').offerId]);
    h.session.nextCover();
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect((commands(h, '/activate')[0]!.body.target as { offerId: string }).offerId).toBe(offer(11, 'cover').offerId);
  });

  it('moves within the hand without a request, and asks for more covers only after the last one', async () => {
    const h = coverHarness();
    const hand = await dealt(h);
    expect(h.session.previousCover()).toBe(false);
    expect(h.session.getState().covers!.index).toBe(0);
    expect(h.session.nextCover()).toBe(true);
    expect(h.session.nextCover()).toBe(true);
    expect(h.session.getState().covers!.index).toBe(2);
    expect(h.session.previousCover()).toBe(true);
    expect(h.session.getState().covers!.index).toBe(1);
    expect(h.session.nextCover()).toBe(true);
    expect(h.calls.map((call) => call.path)).toEqual(['/v1/experience/open']);
    // Past the last cover: one new discover, a new hand, still nothing activated.
    expect(h.session.nextCover()).toBe(true);
    await waitFor(() => expect(commands(h, '/open')).toHaveLength(2));
    await waitFor(() => expect(h.session.getState().phase).toBe('covers'));
    // They join the ones before them: the way back up goes on through both.
    const next = h.session.getState().covers!;
    expect(next).toMatchObject({ id: hand.id, index: 3 });
    expect(next.offers).toHaveLength(6);
    expect(commands(h, '/open')[1]!.body.target).toEqual({ kind: 'discover' });
    expect(commands(h, '/activate')).toHaveLength(0);
  });

  it('opens a Reel first offer and a Scroll without a cover as they arrive', async () => {
    for (const first of ['reel', 'scroll'] as const) {
      const h = coverHarness([first, 'cover']);
      h.session.open({ kind: 'discover' });
      await waitForPhase(h.session, 'active');
      expect(h.session.getState().covers).toBeUndefined();
      expect(commands(h, '/activate')).toHaveLength(1);
      expect(h.session.getState().entry!.kind).toBe(first);
    }
  });

  it('never deals covers for a move the person names: a Keep return, a requested Scroll, a Part, a related link or a format switch', async () => {
    const target = { assetId: offer(0, 'cover').assetId, assetRevision: offer(0, 'cover').assetRevision };
    const named: Record<string, (h: ReturnType<typeof harness>) => unknown> = {
      'Keep return': (h) => h.session.openKept(target, 'top'),
      'requested Scroll': (h) => h.session.open({ kind: 'return', ...target }),
    };
    for (const [label, move] of Object.entries(named)) {
      const h = coverHarness();
      expect([label, move(h)]).toEqual([label, true]);
      await waitForPhase(h.session, 'active');
      expect([label, h.session.getState().covers]).toEqual([label, undefined]);
      expect([label, commands(h, '/activate')]).toHaveLength(2);
    }
    for (const intent of [
      { mode: 'series', direction: 'next' },
      { mode: 'related' },
      { mode: 'variant', to: 'scroll' },
    ] as const) {
      const { h, entry } = await activeThenCovers();
      h.session.navigate(intent);
      await waitForPhase(h.session, 'ready_offer');
      await waitFor(() => expect(h.session.getState().entry).not.toBe(entry));
      expect([intent.mode, h.session.getState().phase]).toEqual([intent.mode, 'active']);
      expect([intent.mode, h.session.getState().covers]).toEqual([intent.mode, undefined]);
      expect([intent.mode, commands(h, '/activate')]).toHaveLength(2);
    }
  });

  it('opens a region at once and never as covers', async () => {
    const r = regionEncounter('cover');
    live.push(r);
    r.session.setForeground(true);
    expect(r.session.openRegion(r.card, 'Deployment · Inference', () => undefined)).toBe(true);
    await waitFor(() => expect(r.session.getState().phase).toBe('active'));
    expect(r.session.getState().covers).toBeUndefined();
    expect(commands(r, '/activate')).toHaveLength(1);
    expect(r.session.getState().entry!.kind).toBe('scroll');
  });

  it('shows the picker for Something different, never covers, and opens only the one picked', async () => {
    const { h } = await activeThenCovers();
    expect(h.session.chooseDirection()).toBe(true);
    await waitForPhase(h.session, 'ready_offer');
    const choices = h.session.getState().choices!;
    expect(choices).toHaveLength(3);
    expect(h.session.getState().covers).toBeUndefined();
    expect(commands(h, '/activate')).toHaveLength(1);
    h.session.pickDirection(choices[1]!.offerId);
    await waitForPhase(h.session, 'active');
    expect(commands(h, '/activate')).toHaveLength(2);
    expect(h.session.getState().covers).toBeUndefined();
  });

  it('deals the hand over the entry on screen when Next idea moves on, and Back returns to that entry with no request', async () => {
    const { h, entry } = await activeThenCovers('scroll');
    expect(entry.kind).toBe('scroll');
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    const hand = h.session.getState().covers!;
    expect(hand.origin).toBe(entry.exposureId);
    expect(hand.offers).toHaveLength(3);
    expect(commands(h, '/navigate')).toHaveLength(1);
    expect(commands(h, '/activate')).toHaveLength(1);
    expect(h.session.canBack()).toBe(true);
    const before = h.calls.length;
    expect(h.session.back()).toBe(true);
    expect(h.calls).toHaveLength(before);
    expect(h.session.getState().phase).toBe('active');
    expect(h.session.getState().covers).toBeUndefined();
    expect(h.session.getState().entry).toBe(entry);
  });

  it('deals a hand for Not interested too, since it is the system that chooses what comes next', async () => {
    const { h, entry } = await activeThenCovers();
    expect(await h.session.notInterested()).toBe(true);
    await waitForPhase(h.session, 'covers');
    expect(h.session.getState().covers!.origin).toBe(entry.exposureId);
    expect(commands(h, '/activate')).toHaveLength(1);
  });

  it('has nothing to go Back to from the first hand: Back is not taken and canBack is false', async () => {
    const h = coverHarness();
    await dealt(h);
    const before = h.calls.length;
    expect(h.session.canBack()).toBe(false);
    expect(h.session.back()).toBe(false);
    expect(h.calls).toHaveLength(before);
    expect(h.session.getState().phase).toBe('covers');
  });

  /** Reads Scroll 1 from a cover, asks for something new, reads Scroll 2 from the new covers, and goes back until Scroll 1 is there again. */
  async function backOnFirstScroll() {
    const h = coverHarness();
    await dealt(h);
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const first = h.session.getState().entry!;
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    for (let steps = 0; h.session.getState().entry !== first || h.session.getState().phase !== 'active'; steps += 1) {
      expect(steps).toBeLessThan(5);
      expect(h.session.back()).toBe(true);
    }
    return { h, first };
  }

  it('goes on from the first Scroll to its own cover, and never back into that Scroll', async () => {
    const { h, first } = await backOnFirstScroll();
    const before = h.calls.length;
    expect(h.session.canBack()).toBe(true);
    expect(h.session.back()).toBe(true);
    expect(h.session.getState().phase).toBe('covers');
    expect(h.calls).toHaveLength(before);
    expect(h.session.getState().covers).toMatchObject({ id: first.fromCover!.handId, index: 0 });
    // Nothing lies behind it: from here Back leaves Explore.
    expect(h.session.canBack()).toBe(false);
    expect(h.session.back()).toBe(false);
  });

  it('goes from a first Scroll that no cover led to back to the last covers, or to fresh ones when those are spent', async () => {
    for (const spent of [false, true]) {
      const h = coverHarness();
      const { id } = await dealt(h);
      h.session.openKept({ assetId: offer(0, 'cover').assetId, assetRevision: offer(0, 'cover').assetRevision }, 'top');
      await waitForPhase(h.session, 'active');
      const opens = commands(h, '/open').length;
      if (spent) fifteenMinutesLater();
      expect(h.session.canBack()).toBe(true);
      expect(h.session.back()).toBe(true);
      await waitForPhase(h.session, 'covers');
      expect(commands(h, '/open')).toHaveLength(spent ? opens + 1 : opens);
      expect(h.session.getState().covers!.id === id).toBe(!spent);
      expect(h.session.getState().covers!.origin).toBeUndefined();
      expect(h.session.canBack()).toBe(false);
    }
  });

  it('returns from a Scroll opened from a cover to that cover, then to the entry the covers were dealt over', async () => {
    const { h, entry } = await activeThenCovers();
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    const hand = h.session.getState().covers!;
    h.session.nextCover();
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const opened = h.session.getState().entry!;
    expect(opened.fromCover).toEqual({ handId: hand.id, index: 1 });
    expect(h.session.canBack()).toBe(true);
    const before = h.calls.length;
    expect(h.session.back()).toBe(true);
    expect(h.session.getState().phase).toBe('covers');
    expect(h.session.getState().covers!.id).toBe(hand.id);
    expect(h.session.getState().covers!.index).toBe(1);
    expect(h.session.getState().covers!.offers).toBe(hand.offers);
    expect(h.calls).toHaveLength(before);
    // The cover can be opened again from there: the hand is still the one dealt.
    expect(h.session.canBack()).toBe(true);
    expect(h.session.back()).toBe(true);
    expect(h.session.getState().phase).toBe('active');
    expect(h.session.getState().entry).toBe(entry);
    expect(h.calls).toHaveLength(before);
  });

  it('goes back from a Scroll to its cover, however long it was read', async () => {
    const { h, entry } = await activeThenCovers();
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    fifteenMinutesLater();
    expect(h.session.canBack()).toBe(true);
    expect(h.session.back()).toBe(true);
    expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { index: 0 } });
    expect(h.session.back()).toBe(true);
    expect(h.session.getState().phase).toBe('active');
    expect(h.session.getState().entry).toBe(entry);
  });

  it('goes from the end of a Scroll to the next cover of its hand without asking the server', async () => {
    const h = coverHarness();
    const hand = await dealt(h);
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const before = h.calls.length;
    h.session.goToCoverAfter(h.session.getState().entry!);
    expect(h.session.getState()).toMatchObject({ phase: 'covers', covers: { id: hand.id, index: 1 } });
    expect(h.calls).toHaveLength(before);
  });

  it('asks for a next one from the end of a Scroll whose hand grew too old while it was read, once', async () => {
    const h = coverHarness();
    const hand = await dealt(h);
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const entry = h.session.getState().entry!;
    expect(h.session.coverAfter(entry)).toMatchObject({ index: 1 });
    fifteenMinutesLater();
    h.session.goToCoverAfter(entry);
    // It says at once that something is coming, and a second press asks for nothing more.
    expect(h.session.getState().phase).toBe('opening');
    h.session.goToCoverAfter(entry);
    await waitForPhase(h.session, 'covers');
    expect(commands(h, '/navigate').map(({ body }) => body.intent)).toEqual([
      { mode: 'vertical', direction: 'next', format: 'scroll' },
    ]);
    expect(h.session.getState().covers!.id).not.toBe(hand.id);
  });

  it('asks for the Scroll of a cover by name when its offer is past its life', async () => {
    const h = coverHarness();
    h.setDealsOn();
    const { assetId, assetRevision } = (await dealt(h)).offers[0]!;
    fifteenMinutesLater();
    expect(h.session.openCover()).toBe(true);
    await waitForPhase(h.session, 'active');
    expect(commands(h, '/open')[1]!.body.target).toEqual({ kind: 'return', assetId, assetRevision });
    expect(h.session.getState().entry!.offer.assetId).toBe(assetId);
  });

  it('opens a cover just inside the hand’s life', async () => {
    const h = coverHarness();
    await dealt(h);
    const real = Date.now;
    jest.spyOn(Date, 'now').mockImplementation(() => real() + 13 * 60_000);
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect(commands(h, '/activate')).toHaveLength(1);
    expect(commands(h, '/open')).toHaveLength(1);
  });

  it('shows new covers after the spent ones when the person comes back to the app', async () => {
    const h = coverHarness();
    const hand = await dealt(h);
    h.session.setForeground(false);
    fifteenMinutesLater();
    h.session.setForeground(true);
    await waitFor(() => expect(commands(h, '/open')).toHaveLength(2));
    await waitForPhase(h.session, 'covers');
    expect(h.session.getState().covers).toMatchObject({ id: hand.id, index: 3 });
    expect(commands(h, '/activate')).toHaveLength(0);
  });

  it('answers an offer the server refuses, and its Scroll by name too, with other covers, never the stale screen', async () => {
    {
      const h = coverHarness();
      const hand = await dealt(h);
      const phases = phasesOf(h);
      h.setActivationProblem('OFFER_UNAVAILABLE');
      h.session.openCover();
      await waitFor(() => expect(commands(h, '/open')).toHaveLength(3));
      await waitForPhase(h.session, 'covers');
      expect(commands(h, '/open').map(({ body }) => (body.target as { kind: string }).kind)).toEqual([
        'discover',
        'return',
        'discover',
      ]);
      await waitFor(() => expect(h.session.getState().covers).toMatchObject({ id: hand.id, index: 3 }));
      expect(commands(h, '/activate')).toHaveLength(2);
      expect(phases).not.toContain('stale');
      expect(h.session.getState().entry).toBeUndefined();
      // The new ones open normally once the server accepts.
      h.setActivationProblem(undefined);
      h.session.openCover();
      await waitForPhase(h.session, 'active');
      expect(commands(h, '/activate')).toHaveLength(3);
    }
  });

  it('a session another tab moved on shows the stale screen, and the covers come down so it is seen', async () => {
    const h = coverHarness();
    await dealt(h);
    h.setActivationProblem('INTENT_REVISION_STALE');
    h.session.openCover();
    await waitForPhase(h.session, 'stale');
    expect(h.session.getState().covers).toBeUndefined();
    expect(commands(h, '/open')).toHaveLength(1);
  });

  it('still treats a refusal that is not about the offer as a failure to open, not a new hand', async () => {
    const h = coverHarness();
    await dealt(h);
    h.setActivationProblem('UNAUTHENTICATED');
    h.session.openCover();
    await waitForPhase(h.session, 'revoked');
    expect(commands(h, '/open')).toHaveLength(1);
    // The revoked screen is what the person sees: no cover is left in front of it.
    expect(h.session.getState().covers).toBeUndefined();
  });

  it('a failure to fetch more covers shows its own screen with a retry, not a frozen cover', async () => {
    const h = coverHarness();
    await dealt(h);
    h.session.nextCover();
    h.session.nextCover();
    h.setOpenFailure(true);
    h.session.nextCover();
    await waitForPhase(h.session, 'offline');
    expect(h.session.getState().covers).toBeUndefined();
    h.setOpenFailure(false);
    h.session.retry();
    await waitForPhase(h.session, 'covers');
  });

  it('opening a kept Scroll takes the covers down at once, so its own screens show', async () => {
    const h = coverHarness();
    await dealt(h);
    expect(h.session.openKept({ assetId: offer(0, 'cover').assetId, assetRevision: 1 }, 'top')).toBe(true);
    expect(h.session.getState().covers).toBeUndefined();
  });

  it("Back is not Explore's on covers with nothing before them, even after a Scroll was opened from one of them", async () => {
    const h = coverHarness();
    await dealt(h);
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect(h.session.back()).toBe(true);
    await waitForPhase(h.session, 'covers');
    h.session.nextCover();
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect(h.session.back()).toBe(true);
    await waitForPhase(h.session, 'covers');
    expect(h.session.canBack()).toBe(false);
    expect(h.session.back()).toBe(false);
  });
});

describe('cover passes and cover time (#748)', () => {
  const live: ReturnType<typeof harness>[] = [];
  let now = 1_000_000;
  beforeEach(() => {
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    for (const h of live.splice(0)) h.scope.end();
  });
  /** A session with covers on, recording at `generation` (odd is on), dealt its first hand of three covers. */
  async function dealtAt(generation: number) {
    const h = harness();
    live.push(h);
    h.setOffers(['cover', 'cover', 'cover']);
    h.session.setForeground(true);
    h.setRecordingGeneration(generation);
    await h.scope.recording!.refresh();
    h.session.open({ kind: 'discover' });
    await waitForPhase(h.session, 'covers');
    return { h, hand: h.session.getState().covers! };
  }
  const bodyOf = (h: ReturnType<typeof harness>, suffix: string, index = 0) => commands(h, suffix)[index]!.body;

  it('opening a cover sends how long it was on screen and the covers passed before it', async () => {
    const { h, hand } = await dealtAt(3);
    now += 2_000;
    h.session.nextCover();
    now += 800;
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const activation = bodyOf(h, '/activate');
    expect(activation.coverMs).toBe(800);
    expect(activation.passes).toEqual([
      { offerId: hand.offers[0]!.offerId, onScreen: '1_5s_to_5s', way: 'next_cover' },
    ]);
  });

  it('a cover opened after going back up to it is not a pass, and its time adds up over both visits', async () => {
    const { h, hand } = await dealtAt(3);
    now += 1_000;
    h.session.nextCover();
    now += 300;
    h.session.previousCover();
    now += 700;
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const activation = bodyOf(h, '/activate');
    expect((activation.target as { offerId: string }).offerId).toBe(hand.offers[0]!.offerId);
    expect(activation.coverMs).toBe(1_700);
    // Moving back up passes nothing, so the second cover is not reported either.
    expect(activation.passes).toBeUndefined();
  });

  it('asking for more covers names the hand it follows and reports every cover of it as passed', async () => {
    const { h, hand } = await dealtAt(3);
    now += 6_000;
    h.session.nextCover();
    now += 500;
    h.session.nextCover();
    now += 1_500;
    h.session.nextCover();
    await waitForPhase(h.session, 'covers');
    expect(commands(h, '/open')).toHaveLength(2);
    const more = bodyOf(h, '/open', 1);
    const { decisionId, sessionId, intentRevision } = hand.deals[0]!.outcome;
    expect(more.after).toEqual({ decisionId, format: 'scroll' });
    expect(more.session).toEqual({ sessionId, expectedIntentRevision: intentRevision });
    expect(more.passes).toEqual([
      { offerId: hand.offers[0]!.offerId, onScreen: 'over_5s', way: 'next_cover' },
      { offerId: hand.offers[1]!.offerId, onScreen: 'under_1_5s', way: 'next_cover' },
      { offerId: hand.offers[2]!.offerId, onScreen: '1_5s_to_5s', way: 'more_covers' },
    ]);
    expect(commands(h, '/activate')).toHaveLength(0);
  });

  it('a cover on screen while the app is in the background does not count', async () => {
    const { h } = await dealtAt(3);
    now += 1_000;
    h.session.setForeground(false);
    now += 60_000;
    h.session.setForeground(true);
    now += 500;
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect(bodyOf(h, '/activate').coverMs).toBe(1_500);
  });

  it('while recording is paused nothing personal is sent: no cover time and no passes', async () => {
    const { h, hand } = await dealtAt(4);
    now += 2_000;
    h.session.nextCover();
    now += 2_000;
    h.session.nextCover();
    now += 2_000;
    h.session.nextCover();
    await waitForPhase(h.session, 'covers');
    const more = bodyOf(h, '/open', 1);
    expect(more.after).toEqual({ decisionId: hand.deals[0]!.outcome.decisionId, format: 'scroll' });
    expect(more.passes).toBeUndefined();
    now += 2_000;
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    const activation = bodyOf(h, '/activate');
    expect(activation.coverMs).toBeUndefined();
    expect(activation.passes).toBeUndefined();
  });

  it('Back from the covers is a pass, reported with the next cover opened', async () => {
    const h = harness();
    live.push(h);
    h.setOffers(['reel']);
    h.session.setForeground(true);
    h.setRecordingGeneration(3);
    await h.scope.recording!.refresh();
    h.session.open({ kind: 'discover' });
    await waitForPhase(h.session, 'active');
    h.setOffers(['cover', 'cover', 'cover']);
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    const left = h.session.getState().covers!;
    now += 3_000;
    expect(h.session.back()).toBe(true);
    expect(h.session.getState().covers).toBeUndefined();
    h.session.navigate({ mode: 'vertical', direction: 'next' });
    await waitForPhase(h.session, 'covers');
    h.session.openCover();
    await waitForPhase(h.session, 'active');
    expect(bodyOf(h, '/activate', 1).passes).toEqual([
      { offerId: left.offers[0]!.offerId, onScreen: '1_5s_to_5s', way: 'left' },
    ]);
  });

  it('reports at most nine passes with one request, and the rest with the next', async () => {
    const h = harness();
    live.push(h);
    h.setOffers(['reel']);
    h.session.setForeground(true);
    h.setRecordingGeneration(3);
    await h.scope.recording!.refresh();
    h.session.open({ kind: 'discover' });
    await waitForPhase(h.session, 'active');
    h.setOffers(['cover', 'cover', 'cover']);
    const passed = new Set<string>();
    const nextHand = async () => {
      h.session.navigate({ mode: 'vertical', direction: 'next' });
      await waitForPhase(h.session, 'covers');
      return h.session.getState().covers!;
    };
    // Seven hands looked through and left; neighbouring hands of the fixture share an offer.
    for (let round = 0; round < 7; round++) {
      for (const offer of (await nextHand()).offers) passed.add(offer.offerId);
      h.session.nextCover();
      h.session.nextCover();
      expect(h.session.back()).toBe(true);
    }
    const reported: string[][] = [];
    for (const activation of [1, 2]) {
      const opened = (await nextHand()).offers[0]!.offerId;
      passed.delete(opened);
      h.session.openCover();
      await waitForPhase(h.session, 'active');
      const passes = bodyOf(h, '/activate', activation).passes as { offerId: string }[];
      reported.push(passes.map((pass) => pass.offerId));
    }
    expect(reported[0]).toHaveLength(9);
    expect(reported.flat()).toEqual([...passed]);
  });
});
