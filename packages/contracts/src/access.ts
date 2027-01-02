import { z } from 'zod';

/**
 * Feature control (#1132, D-522): the parts of the app that can be given to nobody, to chosen groups or to everybody. This is the
 * one list. Everything that is not in it (Scrolls, Explore, Keep, the account, friends, Copy link) is always on.
 *
 * A new name is seen only by the members of `admin` until an admin gives it to somebody. The steps to add a feature or to remove its
 * switch, with those no check asks for, are in `docs/v2/engineering/feature-control.md`.
 */
export const FEATURE_NAMES = ['reels', 'universe', 'talk', 'threads', 'rooms'] as const;
export const FeatureNameSchema = z.enum(FEATURE_NAMES);
export type FeatureName = z.infer<typeof FeatureNameSchema>;

/** What each feature needs. Nobody has a feature without what it needs. */
export const FEATURE_NEEDS: Readonly<Record<FeatureName, readonly FeatureName[]>> = {
  reels: [],
  universe: [],
  talk: [],
  threads: ['talk'],
  rooms: ['talk'],
};

/** One value for each feature. */
export function byFeature<T>(valueOf: (feature: FeatureName) => T): Readonly<Record<FeatureName, T>> {
  return Object.fromEntries(FEATURE_NAMES.map((feature) => [feature, valueOf(feature)])) as Record<FeatureName, T>;
}

/** The built-in group: its members have every feature, also one added later, and only they open the panel. */
export const ADMIN_GROUP_ID = 'admin';

/** What somebody without a feature sees: a short "coming" page, or no trace of it. */
export const WithoutFeatureSchema = z.enum(['coming', 'hidden']);
export type WithoutFeature = z.infer<typeof WithoutFeatureSchema>;

/** What one person sees of one feature. */
export const FeatureSightSchema = z.enum(['on', ...WithoutFeatureSchema.options]);
export type FeatureSight = z.infer<typeof FeatureSightSchema>;
export type FeatureSights = Readonly<Record<FeatureName, FeatureSight>>;

/** Who one feature goes to. No group and not everybody means nobody. */
export interface FeatureAudience {
  readonly everybody: boolean;
  readonly groups: readonly string[];
  /** What the others see. */
  readonly others: WithoutFeature;
}

/**
 * The whole rule of feature control: what a person in these groups sees of each feature. A person has a feature when everybody
 * has it or one of their groups has it, and they also have what it needs. Pure; the server's gate and the panel both use it.
 */
export function sightsOf(
  audiences: Readonly<Record<FeatureName, FeatureAudience>>,
  groups: readonly string[],
): FeatureSights {
  const has = (feature: FeatureName): boolean => {
    if (groups.includes(ADMIN_GROUP_ID)) return true;
    const { everybody, groups: chosen } = audiences[feature];
    return (everybody || chosen.some((group) => groups.includes(group))) && FEATURE_NEEDS[feature].every(has);
  };
  return byFeature((feature) => (has(feature) ? 'on' : audiences[feature].others));
}
