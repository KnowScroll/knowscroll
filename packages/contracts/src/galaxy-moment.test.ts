import { describe, expect, it } from 'vitest';
import {
  GALAXY_MOMENT_POLICY,
  ReadGalaxyMomentsSchema,
  GalaxyMomentsReadSchema,
  ClaimGalaxyMomentSchema,
  GalaxyMomentClaimSchema,
  FinishGalaxyMomentSchema,
  GalaxyMomentFinishedSchema,
  apiContract,
} from './index.js';

// Authored wire syntax only; no real galaxy, claim or display.
const id = (n: number) => `0199f0a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const version = 'galaxy-moment.v1';
const time = (seconds: number) => new Date(Date.UTC(2026, 11, 12) + seconds * 1000).toISOString();
const scope = { universeId: id(9), privacyEpoch: 1 };

describe('the galaxy moment declaration (#982)', () => {
  it('has the claim window of a birth and three own-scope POST routes', () => {
    expect(GALAXY_MOMENT_POLICY).toEqual({ version, claimSeconds: 30 });
    for (const [operation, path] of [
      ['read', 'read'],
      ['claim', 'claim'],
      ['finish', 'finish'],
    ] as const)
      expect(apiContract.galaxyMoment[operation]['~orpc'].route).toMatchObject({
        method: 'POST',
        path: `/v1/universe/galaxy-moments/${path}`,
        successStatus: 200,
      });
  });

  it('parses a read and the galaxies that await, once each', () => {
    expect(ReadGalaxyMomentsSchema.safeParse({ version, readId: id(1) }).success).toBe(true);
    const answer = {
      version,
      readId: id(1),
      scope,
      recordedAt: time(5),
      awaiting: [{ systemId: id(2), formedAt: time(0) }],
    };
    expect(GalaxyMomentsReadSchema.safeParse(answer).success).toBe(true);
    expect(
      GalaxyMomentsReadSchema.safeParse({ ...answer, awaiting: [...answer.awaiting, ...answer.awaiting] }).success,
    ).toBe(false);
    expect(GalaxyMomentsReadSchema.safeParse({ ...answer, version: 'galaxy-moment.v2' }).success).toBe(false);
  });

  it('parses a claim by system and device and nothing else', () => {
    const claim = { version, systemId: id(2), deviceToken: id(3) };
    expect(ClaimGalaxyMomentSchema.safeParse(claim).success).toBe(true);
    expect(ClaimGalaxyMomentSchema.safeParse({ ...claim, claimedBy: 'phone' }).success).toBe(false);
    expect(ClaimGalaxyMomentSchema.safeParse({ ...claim, deviceToken: 'phone' }).success).toBe(false);
  });

  it('answers a claim as claimed for exactly the claim window, or as not claimed with a reason', () => {
    const base = { version, scope, systemId: id(2), recordedAt: time(1) };
    const claimed = {
      ...base,
      outcome: 'claimed',
      claimId: id(4),
      claimedAt: time(1),
      expiresAt: time(31),
      replayed: false,
    };
    expect(GalaxyMomentClaimSchema.safeParse(claimed).success).toBe(true);
    expect(GalaxyMomentClaimSchema.safeParse({ ...claimed, expiresAt: time(61) }).success).toBe(false);
    for (const reason of ['already_claimed', 'finished', 'unavailable'])
      expect(GalaxyMomentClaimSchema.safeParse({ ...base, outcome: 'not_claimed', reason }).success).toBe(true);
    expect(GalaxyMomentClaimSchema.safeParse({ ...base, outcome: 'not_claimed', reason: 'late' }).success).toBe(false);
  });

  it('finishes with shown or skipped, and a recorded answer is the one asked for', () => {
    const finish = { version, systemId: id(2), claimId: id(4), deviceToken: id(3), disposition: 'shown' };
    expect(FinishGalaxyMomentSchema.safeParse(finish).success).toBe(true);
    expect(FinishGalaxyMomentSchema.safeParse({ ...finish, disposition: 'lapsed' }).success).toBe(false);
    const finished = {
      version,
      scope,
      systemId: id(2),
      claimId: id(4),
      recordedAt: time(9),
      requestedDisposition: 'skipped',
      disposition: 'shown',
      outcome: 'already_finished',
    };
    expect(GalaxyMomentFinishedSchema.safeParse(finished).success).toBe(true);
    expect(GalaxyMomentFinishedSchema.safeParse({ ...finished, outcome: 'recorded' }).success).toBe(false);
  });
});
