import {
  ReadGalaxyMomentsSchema,
  GalaxyMomentsReadSchema,
  ClaimGalaxyMomentSchema,
  GalaxyMomentClaimSchema,
  FinishGalaxyMomentSchema,
  GalaxyMomentFinishedSchema,
  GALAXY_MOMENT_POLICY,
  type ProblemCode,
} from '@knowscroll/contracts';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { decideClaim, decideFinish, newClaim } from '../domain/galaxy-moment.js';
import type { GalaxyMomentPorts, GalaxyMomentResult, GalaxyMomentUseCases } from './ports.js';

const version = GALAXY_MOMENT_POLICY.version;
const refused = (code: ProblemCode) => ({ kind: 'refused' as const, code });
const accepted = <T>(value: T): GalaxyMomentResult<T> => ({ kind: 'accepted', value });
const scopeOf = (scope: PersonalScopeTx) => ({
  universeId: scope.authority.universeId,
  privacyEpoch: scope.authority.privacyEpoch,
});

/**
 * The moment a subject becomes a galaxy, claimed and finished once (#982, D-493). It follows a birth's claim-then-finish
 * (`formation-presentation.v1`) and differs in two ways: nothing lapses, and the row is created by the first claim.
 *
 * Authority, for all three: the caller's current personal scope with an active owner, rechecked after waiting for the root lock. A
 * stale epoch answers `PRIVACY_EPOCH_CHANGED`, an inactive owner `UNIVERSE_UNAVAILABLE`; nothing here is reachable for a visitor
 * or for another person's universe. A claim is valid only for a galaxy Geography lists for this person: a system with no galaxy
 * answers exactly as an unknown id does (`not_claimed`, `unavailable`).
 *
 * Effects: `read` writes nothing. `claim` creates or replaces one claim row, or writes nothing when it answers a refusal or repeats
 * the holder's own live claim. `finish` writes one disposition, once. A write advances the personal revision and notifies the
 * scope, as a birth's claim does, so another open device can read again. No job, no model call, no map change.
 *
 * Retries: a claim repeated by the same device token during its live claim returns the same claim. A finish repeated with the
 * same claim answers `already_finished` with the stored answer, which stays whatever is sent later.
 */
export function makeGalaxyMoments(p: GalaxyMomentPorts): GalaxyMomentUseCases {
  const enter = async <T>(
    authority: PersonalAuthority,
    work: (scope: PersonalScopeTx) => Promise<GalaxyMomentResult<T>>,
  ): Promise<GalaxyMomentResult<T>> => {
    const result = await p.withScope(authority, async (scope) =>
      (await p.ownerActive(scope)) ? work(scope) : refused('UNIVERSE_UNAVAILABLE'),
    );
    return result.kind === 'entered'
      ? result.value
      : refused(result.refusal.kind === 'epoch_changed' ? 'PRIVACY_EPOCH_CHANGED' : 'UNIVERSE_UNAVAILABLE');
  };
  const changed = async (scope: PersonalScopeTx) => p.notify(scope, await p.advance(scope));

  return {
    async read(authority, input) {
      const parsed = ReadGalaxyMomentsSchema.safeParse(input);
      if (!parsed.success) return refused('INVALID_REQUEST');
      return enter(authority, async (scope) => {
        const galaxies = await p.readGalaxies(scope);
        if (galaxies.kind === 'refused') return refused('UNIVERSE_UNAVAILABLE');
        const finished = new Set((await p.store.list(scope)).filter((row) => row.finished).map((row) => row.systemId));
        return accepted(
          GalaxyMomentsReadSchema.parse({
            version,
            readId: parsed.data.readId,
            scope: scopeOf(scope),
            recordedAt: p.now().toISOString(),
            awaiting: galaxies.galaxies.filter((galaxy) => !finished.has(galaxy.systemId)),
          }),
        );
      });
    },

    async claim(authority, input) {
      const parsed = ClaimGalaxyMomentSchema.safeParse(input);
      if (!parsed.success) return refused('INVALID_REQUEST');
      const { systemId, deviceToken } = parsed.data;
      return enter(authority, async (scope) => {
        const now = p.now();
        const base = { version, scope: scopeOf(scope), systemId, recordedAt: now.toISOString() };
        const reply = (value: object) => accepted(GalaxyMomentClaimSchema.parse({ ...base, ...value }));
        const galaxies = await p.readGalaxies(scope);
        if (galaxies.kind === 'refused') return refused('UNIVERSE_UNAVAILABLE');
        if (!galaxies.galaxies.some((galaxy) => galaxy.systemId === systemId))
          return reply({ outcome: 'not_claimed', reason: 'unavailable' });
        const row = await p.store.find(scope, systemId);
        const decision = decideClaim(row, deviceToken, now);
        if (decision.kind === 'refuse') return reply({ outcome: 'not_claimed', reason: decision.reason });
        const granted = (claim: { claimId: string; claimedAt: string; expiresAt: string }, replayed: boolean) =>
          reply({
            outcome: 'claimed',
            claimId: claim.claimId,
            claimedAt: claim.claimedAt,
            expiresAt: claim.expiresAt,
            replayed,
          });
        if (decision.kind === 'replay') return granted(decision.claim, true);
        const claim = newClaim(p.newId(), deviceToken, now, GALAXY_MOMENT_POLICY.claimSeconds);
        if (decision.kind === 'grant') await p.store.insert(scope, systemId, claim);
        else if (!(await p.store.takeOver(scope, systemId, row!.claim.claimId, claim)))
          throw new Error('GALAXY_MOMENT_STATE_CONFLICT');
        await changed(scope);
        return granted(claim, false);
      });
    },

    async finish(authority, input) {
      const parsed = FinishGalaxyMomentSchema.safeParse(input);
      if (!parsed.success) return refused('INVALID_REQUEST');
      const { systemId, claimId, deviceToken, disposition } = parsed.data;
      return enter(authority, async (scope) => {
        const now = p.now();
        const row = await p.store.find(scope, systemId);
        const decision = decideFinish(row, { claimId, deviceToken });
        if (decision.kind === 'refuse') return refused('CONFLICT');
        if (decision.kind === 'record') {
          if (!(await p.store.finish(scope, systemId, claimId, disposition, now.toISOString())))
            throw new Error('GALAXY_MOMENT_STATE_CONFLICT');
          await changed(scope);
        }
        return accepted(
          GalaxyMomentFinishedSchema.parse({
            version,
            scope: scopeOf(scope),
            systemId,
            claimId,
            recordedAt: now.toISOString(),
            requestedDisposition: disposition,
            disposition: decision.kind === 'repeat' ? decision.disposition : disposition,
            outcome: decision.kind === 'repeat' ? 'already_finished' : 'recorded',
          }),
        );
      });
    },
  };
}
