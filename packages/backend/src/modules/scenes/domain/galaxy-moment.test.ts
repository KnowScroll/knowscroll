import { describe, expect, it } from 'vitest';
import { decideClaim, decideFinish, newClaim, type MomentRecord } from './galaxy-moment.js';

const system = '0199a000-0000-7000-8000-000000000001';
const phone = '0199a000-0000-7000-8000-0000000000a1';
const laptop = '0199a000-0000-7000-8000-0000000000a2';
const claimId = '0199a000-0000-7000-8000-0000000000c1';
const at = new Date('2026-12-12T10:00:00.000Z');
const later = (seconds: number) => new Date(at.getTime() + seconds * 1000);
const held: MomentRecord = { systemId: system, claim: newClaim(claimId, phone, at, 30) };
const finished = (disposition: 'shown' | 'skipped'): MomentRecord => ({
  ...held,
  finished: { disposition, recordedAt: later(5).toISOString() },
});

describe('a galaxy moment claim', () => {
  it('lasts exactly the claim window of a birth', () => {
    expect(held.claim.claimedAt).toBe('2026-12-12T10:00:00.000Z');
    expect(held.claim.expiresAt).toBe('2026-12-12T10:00:30.000Z');
  });

  it('is granted when nothing was claimed before', () => {
    expect(decideClaim(undefined, phone, at)).toEqual({ kind: 'grant' });
  });

  it('is the same claim, not renewed, when the same device asks again during its live claim', () => {
    expect(decideClaim(held, phone, later(29))).toEqual({ kind: 'replay', claim: held.claim });
  });

  it('is refused to another device during a live claim', () => {
    expect(decideClaim(held, laptop, later(10))).toEqual({ kind: 'refuse', reason: 'already_claimed' });
  });

  it('can be taken over by any device once the claim ran out, the holder included', () => {
    expect(decideClaim(held, laptop, later(30))).toEqual({ kind: 'take_over' });
    expect(decideClaim(held, phone, later(3600))).toEqual({ kind: 'take_over' });
  });

  it('never lapses: after any time without a claim the moment is still there to claim', () => {
    expect(decideClaim(held, laptop, later(365 * 86400))).toEqual({ kind: 'take_over' });
  });

  it('is refused for ever once finished, to the same device and to another, shown or skipped', () => {
    for (const disposition of ['shown', 'skipped'] as const)
      for (const device of [phone, laptop])
        for (const seconds of [0, 10, 60, 86400])
          expect(decideClaim(finished(disposition), device, later(seconds))).toEqual({
            kind: 'refuse',
            reason: 'finished',
          });
  });
});

describe('finishing a galaxy moment', () => {
  const claimant = { claimId, deviceToken: phone };

  it('is recorded for the device and claim that were granted', () => {
    expect(decideFinish(held, claimant)).toEqual({ kind: 'record' });
  });

  it('is refused to another device, another claim and a moment nobody claimed', () => {
    expect(decideFinish(held, { claimId, deviceToken: laptop })).toEqual({ kind: 'refuse' });
    expect(decideFinish(held, { claimId: system, deviceToken: phone })).toEqual({ kind: 'refuse' });
    expect(decideFinish(undefined, claimant)).toEqual({ kind: 'refuse' });
  });

  it('repeats the stored answer when finished again, whatever answer is sent now', () => {
    expect(decideFinish(finished('shown'), claimant)).toEqual({ kind: 'repeat', disposition: 'shown' });
    expect(decideFinish(finished('skipped'), claimant)).toEqual({ kind: 'repeat', disposition: 'skipped' });
  });
});
