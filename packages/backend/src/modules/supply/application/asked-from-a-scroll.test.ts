import { describe, expect, it, vi } from 'vitest';
import type { CreateContentRequest } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import { makeCreateRequest } from './requests.js';
import { makeResolveRequest } from './resolve.js';
import type { Demand, SupplyPorts } from './ports.js';

/**
 * A question asked from a Scroll (D-436, D-536): no Scroll is made for one person any more, so it closes as switched off at create,
 * before any matching job exists, and one that was still waiting closes the same way before any model call.
 */
const NOW = new Date('2026-11-23T12:00:00.000Z');
const REQUEST = '0199a000-0000-7000-8000-000000000001';
const scope = {
  authority: { universeId: '0199a000-0000-7000-8000-0000000000f1', privacyEpoch: 1 },
  revisionAtEntry: 4,
} as unknown as PersonalScopeTx;
const source = {
  exposureId: '0199a000-0000-7000-8000-0000000000e1',
  assetId: '0199a000-0000-7000-8000-0000000000a1',
  assetRevision: 1,
};
const typed = {
  version: 'content-request.v1',
  commandId: '0199a000-0000-7000-8000-0000000000c1',
  intent: {
    kind: 'ask',
    source,
    anchor: { kind: 'stop', stopId: 'stop-one' },
    question: 'Why is the far side of Orrin cold?',
    recordingGeneration: 1,
  },
  language: 'en',
  capabilities: { documentSchemas: ['scroll-document.v4'], blocks: {} },
} as unknown as CreateContentRequest;

const forbidden = (name: string) => vi.fn(() => Promise.reject(new Error(`CI: ${name} must not run`)));

describe('a question asked from a Scroll (D-436)', () => {
  it('closes at create as switched off: no matching job, no model', async () => {
    const inserted: Demand[] = [];
    const enqueue = forbidden('enqueue');
    const ports = {
      now: () => NOW,
      newId: () => REQUEST,
      withScope: (_a: unknown, work: (s: PersonalScopeTx) => Promise<unknown>) =>
        work(scope).then((value) => ({ kind: 'entered', value })),
      receipts: {
        find: () => Promise.resolve({ kind: 'new' }),
        insert: () => Promise.resolve(),
        complete: () => Promise.resolve(),
      },
      store: {
        countOpenPersonDemands: () => Promise.resolve(0),
        insert: (_s: unknown, d: Demand) => {
          inserted.push(d);
          return Promise.resolve();
        },
        lockCommissioning: forbidden('lockCommissioning'),
      },
      fenceRecording: () => Promise.resolve({ kind: 'recording' }),
      checkSource: () => Promise.resolve(true),
      readAskFacts: () =>
        Promise.resolve({ title: 'Orrin', stopText: 'It is cold.', suggestions: ['Why is Orrin tilted?'] }),
      readExact: () => Promise.resolve(undefined),
      catalogue: { current: () => Promise.resolve({ releaseId: 1 }) },
      lockCurrent: () => Promise.resolve([{ ref: source, encounter: {}, availabilityRevision: 1 }]),
      advance: () => Promise.resolve(5),
      notify: () => Promise.resolve(),
      enqueue,
    } as unknown as SupplyPorts;
    await makeCreateRequest(ports)(
      { universeId: scope.authority.universeId, privacyEpoch: 1, actor: { kind: 'account', accountId: 'a' } } as never,
      typed,
    ).catch(() => undefined);
    expect(enqueue).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ status: 'unavailable', reason: 'budget_unavailable', askLimit: 'off' });
  });

  it('closes a question that was still waiting, with no model call', async () => {
    const finished: Demand[] = [];
    const waiting: Demand = {
      id: REQUEST,
      command: typed,
      status: 'matching',
      decision: 'pending',
      requestRevision: 1,
      revision: 3,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    };
    const ports = {
      now: () => NOW,
      withScope: (_a: unknown, work: (s: PersonalScopeTx) => Promise<unknown>) =>
        work(scope).then((value) => ({ kind: 'entered', value })),
      ownerActive: () => Promise.resolve(true),
      lockCurrent: () => Promise.resolve([]),
      store: {
        read: () => Promise.resolve(waiting),
        finish: (_s: unknown, d: Demand) => {
          finished.push(d);
          return Promise.resolve();
        },
      },
      advance: () => Promise.resolve(5),
      notify: () => Promise.resolve(),
    } as unknown as SupplyPorts;
    await makeResolveRequest(
      ports,
      forbidden('the match'),
    )({
      v: 1,
      universeId: scope.authority.universeId,
      privacyEpoch: 1,
      requestId: REQUEST,
    });
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ status: 'unavailable', reason: 'budget_unavailable', askLimit: 'off' });
  });
});
