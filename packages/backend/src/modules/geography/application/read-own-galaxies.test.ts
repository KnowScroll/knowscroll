import { describe, expect, it } from 'vitest';
import type { PersonalScopeTx } from '../../identity/public.js';
import { makeReadOwnGalaxies } from './galaxies.js';
import type { GeographyStore } from './ports.js';

const scope = {} as PersonalScopeTx;
const stored = [
  {
    systemObjectId: '0199a000-0000-7000-8000-000000000001',
    formedAt: '2026-12-12T09:00:00.000Z',
    revision: 4,
    ruleVersion: 'galaxy-rule.v1',
    planetsRequired: 3,
    planetsAtFormation: 3,
  },
];
const read = (active: boolean) =>
  makeReadOwnGalaxies({
    ownerActive: () => Promise.resolve(active),
    store: { galaxies: () => Promise.resolve(stored) } as unknown as GeographyStore,
  });

describe('the caller’s own galaxies for another module (#982)', () => {
  it('lists the system and the time each formed, and none of the rule or counts behind it', async () => {
    expect(await read(true)(scope)).toEqual({
      kind: 'read',
      galaxies: [{ systemId: stored[0]!.systemObjectId, formedAt: '2026-12-12T09:00:00.000Z' }],
    });
  });

  it('refuses an owner that is not active', async () => {
    expect(await read(false)(scope)).toEqual({ kind: 'refused' });
  });
});
