import { MatchmakerOptInSchema, ReadMatchmakerOptInSchema, SetMatchmakerOptInSchema } from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { ok, refuse, type OptInPorts, type OptInRow, type Result } from './ports.js';

/** What a person who has said nothing about matching is: off, and told when they are matched once they turn it on. */
const DEFAULTS = { enabled: false, notifyMatch: true } as const;

/**
 * The person's own opt-in to matching and the switch for being told when they are matched. Every method takes the caller's
 * claimed authority and an unparsed body and rechecks authority itself. Reading creates no evidence and tells nobody anything.
 */
export function makeOptInUseCases(p: OptInPorts) {
  const view = (scope: PersonalScopeTx, accountId: string, row: OptInRow | undefined, profileClaimed: boolean) =>
    MatchmakerOptInSchema.parse({
      version: 'matchmaker.v1',
      scope: { accountId, privacyEpoch: scope.authority.privacyEpoch },
      enabled: row?.enabled ?? DEFAULTS.enabled,
      notifyOnMatch: row?.notifyMatch ?? DEFAULTS.notifyMatch,
      profileClaimed,
    });
  const claimed = async (scope: PersonalScopeTx, accountId: string) =>
    (await p.readPeople(scope, { accountIds: [accountId] })).length > 0;

  return {
    /**
     * The caller's opt-in: off and "tell me" on until they change them, and whether they have a claimed profile, which turning
     * matching on needs. Writes nothing.
     */
    async read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchmakerOptInSchema>>> {
      if (!ReadMatchmakerOptInSchema.safeParse(input).success) return refuse('invalid_input');
      const entered = await p.withScope(authority, async (scope) => {
        if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
        const gate = await p.fenceOwn(scope);
        if (gate.kind !== 'active') return refuse('unavailable');
        const accountId = gate.owner.accountId;
        return ok(view(scope, accountId, await p.store.readOptIn(scope), await claimed(scope, accountId)));
      });
      return entered.kind === 'entered' ? entered.value : refuse('unavailable');
    },

    /**
     * Changes the switches named. Turning matching on needs Rooms, which a person can lose while their yes is stored, and a claimed sharing profile (members of a room show by name) and makes
     * the person's inputs due for the next sweep. Turning it off stops new invitations, forgets the person's inputs and leaves
     * every room and every invitation as it is. Asking for a state a switch already has changes nothing, and the "tell me" switch
     * may be changed whether or not matching is on.
     */
    async set(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchmakerOptInSchema>>> {
      const parsed = SetMatchmakerOptInSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const entered = await p.withScope(authority, async (scope) => {
        if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
        const gate = await p.fenceOwn(scope);
        if (gate.kind !== 'active') return refuse('unavailable');
        const accountId = gate.owner.accountId;
        const before = await p.store.readOptIn(scope);
        const profileClaimed = await claimed(scope, accountId);
        const wasEnabled = before?.enabled ?? DEFAULTS.enabled;
        const enabled = parsed.data.enabled ?? wasEnabled;
        const notifyMatch = parsed.data.notifyOnMatch ?? before?.notifyMatch ?? DEFAULTS.notifyMatch;
        const turnsOn = enabled && !wasEnabled;
        if (turnsOn && !(await p.hasRooms(scope))) return refuse('unavailable');
        if (turnsOn && !profileClaimed) return refuse('profile_required');
        // A person who has said nothing is off with "tell me" on, so asking for exactly that stores nothing.
        if (enabled === wasEnabled && notifyMatch === (before?.notifyMatch ?? DEFAULTS.notifyMatch))
          return ok(view(scope, accountId, before, profileClaimed));
        const now = p.now();
        const row: OptInRow = {
          enabled,
          notifyMatch,
          changedAt: now,
          // A person who just turned matching on is due at once; one who stays on keeps their time; one who is off has none.
          nextCheckAt: !enabled ? null : wasEnabled ? (before?.nextCheckAt ?? now) : now,
        };
        await p.store.saveOptIn(scope, accountId, row);
        if (wasEnabled && !enabled) await p.store.deleteInputs(scope);
        return ok(view(scope, accountId, row, profileClaimed));
      });
      return entered.kind === 'entered' ? entered.value : refuse('unavailable');
    },
  };
}
