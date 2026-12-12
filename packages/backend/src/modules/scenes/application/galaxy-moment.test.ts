import { describe, expect, it } from 'vitest';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type { MomentClaim, MomentRecord } from '../domain/galaxy-moment.js';
import { makeGalaxyMoments } from './galaxy-moment.js';
import type { GalaxyMomentPorts, GalaxyMomentStore } from './ports.js';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const readId = id(0x50);
const phone = id(0xa1);
const laptop = id(0xa2);
const ml = id(0x11);
const earth = id(0x12);
const stranger = id(0x13);
const authority = { universeId: id(2), privacyEpoch: 1 } as unknown as PersonalAuthority;
const scope = { authority: { universeId: id(2), privacyEpoch: 1 } } as unknown as PersonalScopeTx;

/** In-memory ports: one galaxy for Machine learning and one for Earth, a clock, and counters for the writes. */
function world(options: { owner?: boolean; galaxies?: readonly string[] } = {}) {
  let now = new Date('2026-12-12T10:00:00.000Z');
  const rows = new Map<string, { claim: MomentClaim; finished?: NonNullable<MomentRecord['finished']> }>();
  const writes = { advance: 0, notify: 0 };
  let counter = 0x100;
  const store: GalaxyMomentStore = {
    list: () => Promise.resolve([...rows].map(([systemId, row]) => ({ systemId, ...row }))),
    find: (_scope, systemId) => Promise.resolve(rows.has(systemId) ? { systemId, ...rows.get(systemId)! } : undefined),
    insert: (_scope, systemId, claim) => {
      rows.set(systemId, { claim });
      return Promise.resolve();
    },
    takeOver: (_scope, systemId, previous, claim) => {
      const row = rows.get(systemId);
      if (!row || row.finished || row.claim.claimId !== previous) return Promise.resolve(false);
      rows.set(systemId, { claim });
      return Promise.resolve(true);
    },
    finish: (_scope, systemId, claimId, disposition, recordedAt) => {
      const row = rows.get(systemId);
      if (!row || row.finished || row.claim.claimId !== claimId) return Promise.resolve(false);
      rows.set(systemId, { ...row, finished: { disposition, recordedAt } });
      return Promise.resolve(true);
    },
  };
  const ports: GalaxyMomentPorts = {
    withScope: async (_authority, work) => ({ kind: 'entered', value: await work(scope) }),
    ownerActive: () => Promise.resolve(options.owner ?? true),
    readGalaxies: () =>
      Promise.resolve({
        kind: 'read' as const,
        galaxies: (options.galaxies ?? [ml, earth]).map((systemId, n) => ({
          systemId,
          formedAt: `2026-12-1${n}T09:00:00.000Z`,
        })),
      }),
    store,
    advance: () => Promise.resolve(++writes.advance),
    notify: () => {
      writes.notify++;
      return Promise.resolve();
    },
    newId: () => id(counter++),
    now: () => now,
  };
  return {
    moments: makeGalaxyMoments(ports),
    rows,
    writes,
    tick: (seconds: number) => void (now = new Date(now.getTime() + seconds * 1000)),
  };
}
const accepted = <T>(result: { kind: string; value?: T; code?: string }): T => {
  if (result.kind !== 'accepted') throw new Error(`refused: ${result.code}`);
  return result.value as T;
};

describe('reading the moments that await', () => {
  it('lists every galaxy before any claim, in the order they formed, and writes nothing', async () => {
    const w = world();
    const read = accepted(await w.moments.read(authority, { version: 'galaxy-moment.v1', readId }));
    expect(read.awaiting.map((g) => g.systemId)).toEqual([ml, earth]);
    expect(read.scope).toEqual({ universeId: id(2), privacyEpoch: 1 });
    expect(w.rows.size).toBe(0);
    expect(w.writes).toEqual({ advance: 0, notify: 0 });
  });

  it('drops a finished galaxy, shown or skipped, and keeps one that is only claimed', async () => {
    const w = world();
    const claimed = accepted(
      await w.moments.claim(authority, { version: 'galaxy-moment.v1', systemId: ml, deviceToken: phone }),
    );
    if (claimed.outcome !== 'claimed') throw new Error('expected a claim');
    await w.moments.claim(authority, { version: 'galaxy-moment.v1', systemId: earth, deviceToken: phone });
    expect(
      accepted(await w.moments.read(authority, { version: 'galaxy-moment.v1', readId })).awaiting.map(
        (g) => g.systemId,
      ),
    ).toEqual([ml, earth]);
    await w.moments.finish(authority, {
      version: 'galaxy-moment.v1',
      systemId: ml,
      claimId: claimed.claimId,
      deviceToken: phone,
      disposition: 'skipped',
    });
    expect(
      accepted(await w.moments.read(authority, { version: 'galaxy-moment.v1', readId })).awaiting.map(
        (g) => g.systemId,
      ),
    ).toEqual([earth]);
  });

  it('refuses a malformed read and an owner that is not active', async () => {
    expect(await world().moments.read(authority, { version: 'galaxy-moment.v1' })).toEqual({
      kind: 'refused',
      code: 'INVALID_REQUEST',
    });
    expect(await world({ owner: false }).moments.read(authority, { version: 'galaxy-moment.v1', readId })).toEqual({
      kind: 'refused',
      code: 'UNIVERSE_UNAVAILABLE',
    });
  });
});

describe('claiming a moment', () => {
  const ask = (deviceToken: string, systemId = ml) => ({ version: 'galaxy-moment.v1', systemId, deviceToken });

  it('grants the first claim for 30 seconds, creates the row then and not before', async () => {
    const w = world();
    expect(w.rows.size).toBe(0);
    const claim = accepted(await w.moments.claim(authority, ask(phone)));
    expect(claim).toMatchObject({
      outcome: 'claimed',
      replayed: false,
      claimedAt: '2026-12-12T10:00:00.000Z',
      expiresAt: '2026-12-12T10:00:30.000Z',
    });
    expect(w.rows.size).toBe(1);
    expect(w.writes).toEqual({ advance: 1, notify: 1 });
  });

  it('answers the same device during its live claim with that same claim, renewing and writing nothing', async () => {
    const w = world();
    const first = accepted(await w.moments.claim(authority, ask(phone)));
    w.tick(20);
    const again = accepted(await w.moments.claim(authority, ask(phone)));
    expect(again).toMatchObject({ outcome: 'claimed', replayed: true });
    expect(again).toMatchObject({
      claimId: (first as { claimId: string }).claimId,
      expiresAt: '2026-12-12T10:00:30.000Z',
    });
    expect(w.writes).toEqual({ advance: 1, notify: 1 });
  });

  it('refuses another device during a live claim', async () => {
    const w = world();
    await w.moments.claim(authority, ask(phone));
    w.tick(5);
    expect(accepted(await w.moments.claim(authority, ask(laptop)))).toMatchObject({
      outcome: 'not_claimed',
      reason: 'already_claimed',
    });
    expect(w.writes.advance).toBe(1);
  });

  it('lets another device take over an expired claim, however long ago it ran out', async () => {
    const w = world();
    const first = accepted(await w.moments.claim(authority, ask(phone)));
    w.tick(30 * 86400);
    const second = accepted(await w.moments.claim(authority, ask(laptop)));
    expect(second).toMatchObject({ outcome: 'claimed', replayed: false });
    expect((second as { claimId: string }).claimId).not.toBe((first as { claimId: string }).claimId);
    expect(w.rows.get(ml)!.claim.deviceToken).toBe(laptop);
  });

  it('answers a system with no galaxy and an unknown id alike, and writes nothing', async () => {
    const w = world({ galaxies: [earth] });
    const noGalaxy = accepted(await w.moments.claim(authority, ask(phone, ml)));
    const unknown = accepted(await w.moments.claim(authority, ask(phone, stranger)));
    const shape = ({ systemId: _systemId, ...rest }: Record<string, unknown>) => rest;
    expect(shape(noGalaxy)).toEqual(shape(unknown));
    expect(noGalaxy).toMatchObject({ outcome: 'not_claimed', reason: 'unavailable' });
    expect(w.rows.size).toBe(0);
    expect(w.writes.advance).toBe(0);
  });

  it('refuses a malformed claim and an owner that is not active', async () => {
    expect(await world().moments.claim(authority, { version: 'galaxy-moment.v1', systemId: 'x' })).toEqual({
      kind: 'refused',
      code: 'INVALID_REQUEST',
    });
    expect(await world({ owner: false }).moments.claim(authority, ask(phone))).toEqual({
      kind: 'refused',
      code: 'UNIVERSE_UNAVAILABLE',
    });
  });
});

describe('finishing a moment', () => {
  const setup = async () => {
    const w = world();
    const claim = accepted(
      await w.moments.claim(authority, { version: 'galaxy-moment.v1', systemId: ml, deviceToken: phone }),
    );
    if (claim.outcome !== 'claimed') throw new Error('expected a claim');
    const finish = (disposition: 'shown' | 'skipped', over: Record<string, unknown> = {}) =>
      w.moments.finish(authority, {
        version: 'galaxy-moment.v1',
        systemId: ml,
        claimId: claim.claimId,
        deviceToken: phone,
        disposition,
        ...over,
      });
    return { w, claim, finish };
  };

  it('records shown for the claimant, then refuses every new claim as finished', async () => {
    const { w, finish } = await setup();
    expect(accepted(await finish('shown'))).toMatchObject({ outcome: 'recorded', disposition: 'shown' });
    expect(w.rows.get(ml)!.finished?.disposition).toBe('shown');
    for (const deviceToken of [phone, laptop])
      expect(
        accepted(await w.moments.claim(authority, { version: 'galaxy-moment.v1', systemId: ml, deviceToken })),
      ).toMatchObject({ outcome: 'not_claimed', reason: 'finished' });
  });

  it('is idempotent for the same answer and never overwrites the first answer', async () => {
    const { w, finish } = await setup();
    await finish('shown');
    const writes = { ...w.writes };
    expect(accepted(await finish('shown'))).toMatchObject({ outcome: 'already_finished', disposition: 'shown' });
    expect(accepted(await finish('skipped'))).toMatchObject({
      outcome: 'already_finished',
      requestedDisposition: 'skipped',
      disposition: 'shown',
    });
    expect(w.writes).toEqual(writes);
  });

  it('refuses a device that is not the claimant, a claim that was taken over and a moment nobody claimed', async () => {
    const { w, finish } = await setup();
    expect(await finish('shown', { deviceToken: laptop })).toEqual({ kind: 'refused', code: 'CONFLICT' });
    expect(await finish('shown', { systemId: earth })).toEqual({ kind: 'refused', code: 'CONFLICT' });
    w.tick(60);
    await w.moments.claim(authority, { version: 'galaxy-moment.v1', systemId: ml, deviceToken: laptop });
    expect(await finish('shown')).toEqual({ kind: 'refused', code: 'CONFLICT' });
    expect(w.rows.get(ml)!.finished).toBeUndefined();
  });

  it('records from a claimant whose claim ran out when nobody took it over', async () => {
    const { w, finish } = await setup();
    w.tick(120);
    expect(accepted(await finish('shown'))).toMatchObject({ outcome: 'recorded', disposition: 'shown' });
  });
});
