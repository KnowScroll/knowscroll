/**
 * A person's superclusters and clusters (#871, D-446): plain code groups their stars, once, by how close the stars' subjects
 * are in the catalogue; the Cartographer's model only names the groups. Pure: no clock, no store, no randomness.
 */

/** The grouping's policy numbers. Experimental, like the formation thresholds: a change applies to groups formed after it. */
export const GROUPING = {
  /** A new star joins the cluster whose stars are closest to it on average, when that mean closeness is at least this. */
  clusterCloseness: 0.5,
  /**
   * A new cluster joins the supercluster whose stars are closest to its first star on average, when at least this. It sits
   * between the scores of release 1's stars (0.25 and 0.30), so their groups are the same in whatever order they form.
   */
  superclusterCloseness: 0.28,
  /** At most this many groups are offered to the model for a name in one run; any others take their first star's name. */
  namesPerRun: 16,
  /** At most this many of a group's planet names are shown to the model. */
  planetNamesPerGroup: 12,
} as const;

export type GroupLevel = 'cluster' | 'supercluster';

/** A group's key: its level and the system (catalogue id) of the star that founded it, which never changes. */
export const groupKey = (level: GroupLevel, founder: string) => `${level}:${founder}`;

/** A person's grouping as the domain sees it: stars by their system's catalogue id, every list in the order it formed. */
export interface Grouping {
  readonly superclusters: readonly { readonly key: string }[];
  readonly clusters: readonly { readonly key: string; readonly superclusterKey: string }[];
  readonly stars: readonly { readonly systemId: string; readonly clusterKey: string }[];
}

/** How close two systems' subjects are, from 0 to 1. A pair the catalogue does not score is 0, so it never groups. */
export type Closeness = (systemA: string, systemB: string) => number;

/** A group that formed or gained a star: the groups whose name is due. `stars` are all its stars afterwards, in join order. */
export interface TouchedGroup {
  readonly key: string;
  readonly level: GroupLevel;
  readonly formed: boolean;
  readonly stars: readonly string[];
}

export interface GroupPlan {
  /** The grouping afterwards: what was there, then what this plan adds, in order. */
  readonly grouping: Grouping;
  /** The groups that formed or gained a star, in the order they formed (older first). */
  readonly touched: readonly TouchedGroup[];
}

/** Scores are compared in whole thousandths (the catalogue holds three decimals), so no rounding decides a mean at a threshold. */
const thousandths = (score: number) => Math.round(score * 1000);

/** The group whose stars are closest to `systemId` on average, when that is at least `threshold`; the older one on a tie. */
function closest<T>(
  groups: readonly T[],
  starsOf: (group: T) => readonly string[],
  systemId: string,
  closeness: Closeness,
  threshold: number,
): T | undefined {
  // A mean is compared as a fraction (total over count), never divided.
  let best: { readonly group: T; readonly total: number; readonly count: number } | undefined;
  for (const group of groups) {
    const stars = starsOf(group);
    if (!stars.length) continue;
    const total = stars.reduce((sum, star) => sum + thousandths(closeness(systemId, star)), 0);
    if (best === undefined || total * best.count > best.total * stars.length)
      best = { group, total, count: stars.length };
  }
  return best !== undefined && best.total >= thousandths(threshold) * best.count ? best.group : undefined;
}

/**
 * Groups `newStars` (systems' catalogue ids, in the order they formed) into `current`. Each star joins the cluster whose stars
 * are closest to it on average, if that mean reaches `clusterCloseness`; otherwise it founds a cluster, which joins the
 * supercluster whose stars are closest to that star on average, if that reaches `superclusterCloseness`, or founds one. The
 * mean, not the closest single star, keeps one close pair from chaining unrelated stars together. Nothing already grouped
 * moves: a star never changes cluster and a cluster never changes supercluster. A star already grouped, or named twice, is
 * grouped once. Never throws.
 */
export function planGroups(
  current: Grouping,
  newStars: readonly string[],
  closeness: Closeness,
  policy: Pick<typeof GROUPING, 'clusterCloseness' | 'superclusterCloseness'> = GROUPING,
): GroupPlan {
  const superclusters = [...current.superclusters];
  const clusters = [...current.clusters];
  const stars = [...current.stars];
  const touched = new Map<string, { readonly level: GroupLevel; readonly formed: boolean }>();
  const touch = (key: string, level: GroupLevel, formed: boolean) => {
    if (!touched.has(key)) touched.set(key, { level, formed });
  };
  const starsOfCluster = (key: string) => stars.filter((star) => star.clusterKey === key).map((star) => star.systemId);
  const starsOfSupercluster = (key: string) => {
    const inside = new Set(clusters.filter((cluster) => cluster.superclusterKey === key).map((cluster) => cluster.key));
    return stars.filter((star) => inside.has(star.clusterKey)).map((star) => star.systemId);
  };
  for (const systemId of newStars) {
    if (stars.some((star) => star.systemId === systemId)) continue;
    const cluster = closest(
      clusters,
      (group) => starsOfCluster(group.key),
      systemId,
      closeness,
      policy.clusterCloseness,
    );
    if (cluster) {
      touch(cluster.key, 'cluster', false);
      touch(cluster.superclusterKey, 'supercluster', false);
      stars.push({ systemId, clusterKey: cluster.key });
      continue;
    }
    const supercluster = closest(
      superclusters,
      (group) => starsOfSupercluster(group.key),
      systemId,
      closeness,
      policy.superclusterCloseness,
    );
    const superclusterKey = supercluster?.key ?? groupKey('supercluster', systemId);
    if (!supercluster) {
      superclusters.push({ key: superclusterKey });
      touch(superclusterKey, 'supercluster', true);
    } else touch(superclusterKey, 'supercluster', false);
    const clusterKey = groupKey('cluster', systemId);
    clusters.push({ key: clusterKey, superclusterKey });
    touch(clusterKey, 'cluster', true);
    stars.push({ systemId, clusterKey });
  }
  const order = [...superclusters, ...clusters].map((group) => group.key);
  return {
    grouping: { superclusters, clusters, stars },
    touched: [...touched.entries()]
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([key, { level, formed }]) => ({
        key,
        level,
        formed,
        stars: level === 'cluster' ? starsOfCluster(key) : starsOfSupercluster(key),
      })),
  };
}

/**
 * A group a run asks the model to name, frozen with the run's context (#871, D-446). `stars` are the group's systems
 * (catalogue ids) after the run, in join order: a name is used only for a group that ends the run with exactly these stars.
 * The model sees the names of the group's stars and of the planets the person formed in them, never anything they read.
 */
export interface NamingRequest {
  readonly key: string;
  readonly level: GroupLevel;
  readonly stars: readonly string[];
  readonly starNames: readonly string[];
  readonly planetNames: readonly string[];
  /** The group's name now, for a group that gains a star. */
  readonly name?: string;
}

/** The groups a run asks the model to name. Absent from a context with none, and from contexts frozen before grouping. */
export interface GroupNaming {
  readonly groups: readonly NamingRequest[];
}

/** A name the model proposed for a group, as `cartographer-proposal.v1`'s `groupNames` carries it. */
export interface ProposedGroupName {
  readonly key: string;
  readonly name: string;
}

/** Words that would say how much was read, or how well, which a group's name must not (D-006, `AGENTS.md`). */
const REFUSED_WORDS: ReadonlySet<string> = new Set([
  'advanced',
  'beginner',
  'big',
  'bigger',
  'biggest',
  'complete',
  'completed',
  'expert',
  'huge',
  'largest',
  'level',
  'lots',
  'many',
  'master',
  'mastered',
  'mastery',
  'most',
  'my',
  'progress',
  'score',
  'your',
]);

/** Letters of any script, single spaces, apostrophes, hyphens and "&"; it starts and ends with a letter. No digits. */
const PLAIN_NAME = /^\p{L}(?:[\p{L}'’&-]| (?=[\p{L}&]))*\p{L}$/u;
export const GROUP_NAME = { minChars: 2, maxChars: 32, maxWords: 4 } as const;

/** A name as it is compared with another: lower case, letters only, so "The night sky" equals "the night-sky". */
const comparable = (name: string) => name.toLocaleLowerCase('en').replace(/[^\p{L}]/gu, '');

/**
 * Why a name the model wrote for a group cannot be used, or `undefined` when it can. Code checks what it can: the shape
 * (short, plain letters, no digits), no word that states an amount or mastery, and no clash with another of the person's
 * groups or with any of their stars (a group is named more broadly than a star, so star, cluster and supercluster never all
 * say the same word). It cannot judge meaning; the role's instructions ask for that.
 */
export function groupNameIssue(
  name: string,
  taken: { readonly groupNames: readonly string[]; readonly starNames: readonly string[] },
): 'shape' | 'refused_word' | 'clash' | undefined {
  if (name.length < GROUP_NAME.minChars || name.length > GROUP_NAME.maxChars || !PLAIN_NAME.test(name)) return 'shape';
  const words = name.split(' ');
  if (words.length > GROUP_NAME.maxWords) return 'shape';
  if (words.some((word) => REFUSED_WORDS.has(word.toLocaleLowerCase('en').replace(/[^\p{L}]/gu, ''))))
    return 'refused_word';
  const key = comparable(name);
  if ([...taken.groupNames, ...taken.starNames].some((other) => comparable(other) === key)) return 'clash';
  return undefined;
}
