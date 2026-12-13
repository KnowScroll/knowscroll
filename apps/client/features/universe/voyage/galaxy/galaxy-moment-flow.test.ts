import type { GalaxyMomentOutcome } from '@knowscroll/client-core';
import type { GalaxyMomentClaim, GalaxyMomentsRead } from '@knowscroll/contracts';
import { afterClaim, galaxyAtRest, momentToClaim } from './galaxy-moment-flow';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const at = '2026-12-12T10:00:00.000Z';
const scope = { universeId: id(2), privacyEpoch: 1 };

const read = (...systems: number[]): GalaxyMomentOutcome<GalaxyMomentsRead> => ({
  status: 'ready',
  value: {
    version: 'galaxy-moment.v1',
    readId: id(10),
    scope,
    recordedAt: at,
    awaiting: systems.map((system) => ({ systemId: id(system), formedAt: at })),
  },
});

const claim = (
  answer: 'claimed' | 'already_claimed' | 'finished' | 'unavailable',
): GalaxyMomentOutcome<GalaxyMomentClaim> => ({
  status: 'ready',
  value:
    answer === 'claimed'
      ? {
          version: 'galaxy-moment.v1',
          scope,
          systemId: id(11),
          recordedAt: at,
          outcome: 'claimed',
          claimId: id(12),
          claimedAt: at,
          expiresAt: '2026-12-12T10:00:30.000Z',
          replayed: false,
        }
      : {
          version: 'galaxy-moment.v1',
          scope,
          systemId: id(11),
          recordedAt: at,
          outcome: 'not_claimed',
          reason: answer,
        },
});

describe('which galaxy’s moment this device claims', () => {
  it('takes the first waiting galaxy it can draw, in the order they formed', () => {
    expect(momentToClaim({ own: true, read: read(11, 21, 31), drawable: [id(31), id(21)] })).toBe(id(21));
    expect(momentToClaim({ own: true, read: read(11), drawable: [id(11)] })).toBe(id(11));
  });

  it('claims nothing for a galaxy the stage does not draw, or when none waits', () => {
    expect(momentToClaim({ own: true, read: read(11), drawable: [id(99)] })).toBeNull();
    expect(momentToClaim({ own: true, read: read(), drawable: [id(11)] })).toBeNull();
  });

  it('never claims in anyone else’s Universe', () => {
    expect(momentToClaim({ own: false, read: read(11), drawable: [id(11)] })).toBeNull();
  });

  it('claims nothing when the read did not come back', () => {
    expect(
      momentToClaim({ own: true, read: { status: 'unavailable', reason: 'network' }, drawable: [id(11)] }),
    ).toBeNull();
  });
});

describe('what a claim lets the device do', () => {
  it('plays the moment only when it was granted', () => {
    expect(afterClaim(claim('claimed'), false)).toEqual({ then: 'play', claimId: id(12) });
  });

  it('plays nothing when another device has it, it is finished, the galaxy is unknown, or the call failed', () => {
    for (const answer of ['already_claimed', 'finished', 'unavailable'] as const)
      expect(afterClaim(claim(answer), false)).toEqual({ then: 'nothing' });
    expect(afterClaim({ status: 'unavailable', reason: 'temporarily_unavailable' }, false)).toEqual({
      then: 'nothing',
    });
    expect(afterClaim({ status: 'unavailable', reason: 'conflict' }, true)).toEqual({ then: 'nothing' });
  });

  it('shows the finished galaxy under reduced motion, and the moment is over at once', () => {
    expect(afterClaim(claim('claimed'), true)).toEqual({ then: 'show-finished', claimId: id(12) });
    expect(afterClaim(claim('already_claimed'), true)).toEqual({ then: 'nothing' });
  });
});

describe('where the camera rests for the moment', () => {
  const drawn = [{ systemId: id(11) }, { systemId: id(12) }];
  const at = (where: Partial<Parameters<typeof galaxyAtRest>[0]> = {}) =>
    galaxyAtRest({
      own: true,
      target: { stop: 'galaxy', systemId: id(11), heart: false },
      flying: false,
      drawn,
      ...where,
    });

  it('is the galaxy the camera rests at, at its own stop', () => {
    expect(at()).toBe(id(11));
    expect(at({ target: { stop: 'galaxy', systemId: id(12) } })).toBe(id(12));
  });

  it('is none in a friend’s Universe or with the new look off, where the stage is not given as the person’s own', () => {
    expect(at({ own: false })).toBeNull();
  });

  it('is none in a flight, so the moment waits until the camera has come', () => {
    expect(at({ flying: true })).toBeNull();
  });

  it('is none at the galaxy’s heart, at a star or a planet of it, or away from it', () => {
    expect(at({ target: { stop: 'galaxy', systemId: id(11), heart: true } })).toBeNull();
    for (const stop of ['star', 'planet', 'ground', 'cluster', 'supercluster', 'universe', 'web', 'outer'] as const)
      expect(at({ target: { stop, systemId: id(11) } })).toBeNull();
    expect(at({ target: { stop: 'galaxy', systemId: null } })).toBeNull();
  });

  it('is none for a galaxy the stage does not draw', () => {
    expect(at({ target: { stop: 'galaxy', systemId: id(99) } })).toBeNull();
    expect(at({ drawn: [] })).toBeNull();
  });
});
