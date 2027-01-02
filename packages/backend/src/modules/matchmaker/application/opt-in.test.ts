import { describe, expect, it } from 'vitest';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { makeOptInUseCases } from './opt-in.js';
import type { MatchmakerStore, OptInPorts, OptInRow } from './ports.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const NOW = new Date('2026-12-12T08:00:00.000Z');
const me = id(1);
const authority = {
  universeId: id(2),
  privacyEpoch: 3,
  actor: { kind: 'account', accountId: me },
} as unknown as PersonalAuthority;
const scope = { authority } as unknown as PersonalScopeTx;

interface Fake {
  readonly ports: OptInPorts;
  /** The opt-in row the store holds. */
  readonly stored: { row: OptInRow | undefined };
  readonly inputsDeleted: { count: number };
}

function fake(options: { claimed?: boolean; row?: OptInRow; active?: boolean; hasRooms?: boolean } = {}): Fake {
  const stored = { row: options.row };
  const inputsDeleted = { count: 0 };
  const store: Pick<MatchmakerStore, 'readOptIn' | 'saveOptIn' | 'deleteInputs'> = {
    readOptIn: () => Promise.resolve(stored.row),
    saveOptIn: (_scope, _account, row) => {
      stored.row = row;
      return Promise.resolve();
    },
    deleteInputs: () => {
      inputsDeleted.count += 1;
      return Promise.resolve();
    },
  };
  const ports: OptInPorts = {
    withScope: (_authority, work) => work(scope).then((value) => ({ kind: 'entered' as const, value })),
    fenceOwn: () =>
      Promise.resolve(
        options.active === false
          ? { kind: 'unavailable' as const }
          : { kind: 'active' as const, owner: { accountId: me, universeId: id(2), privacyEpoch: 3 } },
      ),
    readPeople: () =>
      Promise.resolve(
        options.claimed === false
          ? []
          : [{ accountId: me, person: { kind: 'person', personId: id(9), handle: 'mira', displayName: 'Mira' } }],
      ),
    hasRooms: () => Promise.resolve(options.hasRooms !== false),
    store: store as MatchmakerStore,
    now: () => NOW,
  };
  return { ports, stored, inputsDeleted };
}

const read = { version: 'matchmaker.v1' as const };
const on = (patch: Partial<OptInRow> = {}): OptInRow => ({
  enabled: true,
  notifyMatch: true,
  changedAt: new Date('2026-12-01T00:00:00.000Z'),
  nextCheckAt: new Date('2026-12-12T20:00:00.000Z'),
  ...patch,
});

describe('the opt-in to matching (v6 5.3)', () => {
  it('is off, with "tell me" on, for a person who said nothing, and says whether they can turn it on', async () => {
    const cases = makeOptInUseCases(fake({ claimed: true }).ports);
    expect(await cases.read(authority, read)).toEqual({
      kind: 'ok',
      value: {
        version: 'matchmaker.v1',
        scope: { accountId: me, privacyEpoch: 3 },
        enabled: false,
        notifyOnMatch: true,
        profileClaimed: true,
      },
    });
    const unclaimed = makeOptInUseCases(fake({ claimed: false }).ports);
    expect(await unclaimed.read(authority, read)).toMatchObject({ value: { enabled: false, profileClaimed: false } });
  });

  it('reads nothing but its own shape: no reason, no planet, no star in any answer', async () => {
    const result = await makeOptInUseCases(fake({ row: on() }).ports).read(authority, read);
    expect(result.kind === 'ok' && Object.keys(result.value).sort()).toEqual([
      'enabled',
      'notifyOnMatch',
      'profileClaimed',
      'scope',
      'version',
    ]);
  });

  it('turns matching on for a person with a claimed profile, and makes their inputs due now', async () => {
    const f = fake({ claimed: true });
    const result = await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', enabled: true });
    expect(result).toMatchObject({ kind: 'ok', value: { enabled: true, notifyOnMatch: true } });
    expect(f.stored.row).toEqual({ enabled: true, notifyMatch: true, changedAt: NOW, nextCheckAt: NOW });
  });

  it('refuses to turn matching on without a claimed profile, and stores nothing', async () => {
    const f = fake({ claimed: false });
    expect(await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', enabled: true })).toEqual({
      kind: 'refused',
      code: 'profile_required',
    });
    expect(f.stored.row).toBeUndefined();
  });

  it('is not turned on by a person without Rooms, who can still read it, end it and change "tell me"', async () => {
    const off = fake({ hasRooms: false });
    expect(await makeOptInUseCases(off.ports).set(authority, { version: 'matchmaker.v1', enabled: true })).toEqual({
      kind: 'refused',
      code: 'unavailable',
    });
    expect(off.stored.row).toBeUndefined();

    const stored = fake({ hasRooms: false, row: on() });
    const cases = makeOptInUseCases(stored.ports);
    expect(await cases.read(authority, read)).toMatchObject({ value: { enabled: true } });
    expect(await cases.set(authority, { version: 'matchmaker.v1', notifyOnMatch: false })).toMatchObject({
      kind: 'ok',
    });
    expect(await cases.set(authority, { version: 'matchmaker.v1', enabled: false })).toMatchObject({
      value: { enabled: false, notifyOnMatch: false },
    });
    expect(stored.inputsDeleted.count).toBe(1);
  });

  it('turns matching off without touching rooms: the opt-in is off, no next look is due and the inputs are forgotten', async () => {
    const f = fake({ row: on() });
    const result = await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', enabled: false });
    expect(result).toMatchObject({ kind: 'ok', value: { enabled: false } });
    expect(f.stored.row).toMatchObject({ enabled: false, nextCheckAt: null, changedAt: NOW });
    expect(f.inputsDeleted.count).toBe(1);
  });

  it('lets a person turn matching off even when they no longer have a claimed profile', async () => {
    const f = fake({ claimed: false, row: on() });
    expect(await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', enabled: false })).toMatchObject(
      {
        kind: 'ok',
        value: { enabled: false, profileClaimed: false },
      },
    );
  });

  it('changes nothing when the switch already has the state asked for', async () => {
    const row = on();
    const f = fake({ row });
    await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', enabled: true, notifyOnMatch: true });
    expect(f.stored.row).toBe(row);
    const off = fake({ claimed: true });
    await makeOptInUseCases(off.ports).set(authority, { version: 'matchmaker.v1', enabled: false });
    expect(off.stored.row).toBeUndefined();
    expect(off.inputsDeleted.count).toBe(0);
  });

  it('keeps the next look of a person who stays on', async () => {
    const f = fake({ row: on() });
    await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', notifyOnMatch: false });
    expect(f.stored.row).toMatchObject({ enabled: true, notifyMatch: false, nextCheckAt: on().nextCheckAt });
  });

  it('stores "tell me when I am matched" whether or not matching is on, and needs no profile for it', async () => {
    const f = fake({ claimed: false });
    const result = await makeOptInUseCases(f.ports).set(authority, { version: 'matchmaker.v1', notifyOnMatch: false });
    expect(result).toMatchObject({ kind: 'ok', value: { enabled: false, notifyOnMatch: false } });
    expect(f.stored.row).toEqual({ enabled: false, notifyMatch: false, changedAt: NOW, nextCheckAt: null });
    expect(f.inputsDeleted.count).toBe(0);
  });

  it('refuses a body that names no switch, one that is not the contract, and a caller who is not active', async () => {
    const cases = makeOptInUseCases(fake().ports);
    expect(await cases.set(authority, { version: 'matchmaker.v1' })).toEqual({
      kind: 'refused',
      code: 'invalid_input',
    });
    expect(await cases.set(authority, { version: 'matchmaker.v1', enabled: 'yes' })).toEqual({
      kind: 'refused',
      code: 'invalid_input',
    });
    expect(await cases.read(authority, { version: 'matchmaker.v2' })).toEqual({
      kind: 'refused',
      code: 'invalid_input',
    });
    const inactive = makeOptInUseCases(fake({ active: false }).ports);
    expect(await inactive.read(authority, read)).toEqual({ kind: 'refused', code: 'unavailable' });
    expect(await inactive.set(authority, { version: 'matchmaker.v1', enabled: true })).toEqual({
      kind: 'refused',
      code: 'unavailable',
    });
  });
});
