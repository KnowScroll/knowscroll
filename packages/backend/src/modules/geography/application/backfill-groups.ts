import { BackfillGroupsJobSchema } from '../events.js';
import { contextCatalogue, settleGroups } from './groups.js';
import type { GeographyPorts } from './ports.js';

/** Worker consumer of `geography.backfill-groups`: how many stars the job grouped (none when nothing waited or it was skipped). */
export type BackfillGroups = (job: unknown) => Promise<{ readonly grouped: number }>;

/**
 * Groups, at once, the stars of one person that formed before grouping existed (#871, D-446). Without it they wait for the
 * person's next Cartographer run, which needs new reading. It is `settleGroups` with no model and no names, so every new
 * group takes its first star's name until it gains a star, and the model names it then, as it does for any group. Nothing
 * already grouped moves, and running it again groups nothing.
 *
 * Authority: a system actor under the person's personal root lock, rechecking the epoch and that the owner is active, as the
 * Cartographer's settle does. It reads the current catalogue release, pinned, and the person's stars and groups; it writes
 * groups and memberships, nothing else. It advances no revision and sends no notice, because the Cartographer's settle
 * advances none for the groups it writes either (a delta's own apply does, for the places it forms): a Universe shows the
 * groups the next time it reads them. No model call, no network wait, no new run. A run in flight is safe: its settle finds
 * these stars grouped, and a star it forms joins their groups.
 *
 * The job names only a universe and an epoch, and so does everything it logs.
 */
export function makeBackfillGroups(
  p: Pick<GeographyPorts, 'withScope' | 'ownerActive' | 'store' | 'mac' | 'catalogue'>,
): BackfillGroups {
  return async (payload) => {
    const job = BackfillGroupsJobSchema.parse(payload);
    const result = await p.withScope(
      {
        universeId: job.universeId,
        privacyEpoch: job.privacyEpoch,
        actor: { kind: 'system', purpose: 'geography.backfill-groups' },
      },
      async (scope) => {
        if (!(await p.ownerActive(scope)) || !(await p.store.hasUngroupedStars(scope))) return 0;
        const catalogue = await contextCatalogue(p, {});
        return catalogue === undefined ? 0 : settleGroups(p, scope, catalogue, undefined, undefined);
      },
    );
    return { grouped: result.kind === 'entered' ? result.value : 0 };
  };
}
