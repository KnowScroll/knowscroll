import { FEATURE_NAMES, type FeatureName } from '@knowscroll/contracts';
import { ADMIN, settingOf, type FeatureMark, type WithoutFeature } from '../domain/state.js';
import type { InAccessTransaction } from './ports.js';
import { peopleWith, removedFeatures } from './sights.js';

/** Where an agent starts that takes a switch out of the code: what each feature is set to, and what is stored for nothing. */
export interface AccessReport {
  readonly revision: number;
  readonly people: number;
  readonly admins: number;
  readonly features: readonly {
    readonly feature: FeatureName;
    readonly goesTo: 'everybody' | 'nobody' | readonly string[];
    readonly people: number;
    readonly others: WithoutFeature;
    /** Since when it goes to these people, and for how many whole days; `null`: never changed since it was added. */
    readonly since: string | null;
    readonly days: number | null;
    readonly mark: FeatureMark;
  }[];
  /** Stored features whose name the code no longer has. A migration can delete their rows. */
  readonly removed: readonly string[];
}

const DAY_MS = 86_400_000;

/** Read-only: names features and groups, never a person. */
export function makeAccessReport(deps: {
  readonly inTransaction: InAccessTransaction;
  readonly now: () => Date;
}): () => Promise<AccessReport> {
  return () =>
    deps.inTransaction('look', async (tx) => {
      const [state, people] = [await tx.state(), await tx.countPeople()];
      const counts = peopleWith(state, people);
      return {
        revision: state.revision,
        people,
        admins: state.groups.get(ADMIN)?.members.size ?? 0,
        features: FEATURE_NAMES.map((feature) => {
          const { everybody, groups, others, since, mark } = settingOf(state, feature);
          const names = [...groups].map((groupId) => state.groups.get(groupId)?.name ?? groupId).sort();
          return {
            feature,
            goesTo: everybody ? 'everybody' : names.length === 0 ? 'nobody' : names,
            people: counts[feature],
            others,
            since: since?.toISOString() ?? null,
            days: since === null ? null : Math.floor((deps.now().getTime() - since.getTime()) / DAY_MS),
            mark,
          };
        }),
        removed: removedFeatures(state),
      };
    });
}
