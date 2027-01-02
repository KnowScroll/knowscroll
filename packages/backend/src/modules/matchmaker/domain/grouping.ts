/**
 * Grouping strangers who read the same thing (v6 5.3). Pure and deterministic: the same readers, relations, rules and seed always
 * give the same groups, whatever order the readers arrive in. It knows nothing of rooms, models or a database.
 *
 * The rules, in the order they decide:
 * - A group has `minGroup` to `maxGroup` readers and a topic every one of them formed: a planet first, and only for the readers a
 *   planet did not take, a system whose star every member formed.
 * - The topic is one the library covers.
 * - Two readers where one blocked the other never sit in a group, whichever way round the block is.
 * - A group is never only friends: at least one pair in it are strangers.
 * - A reader is never grouped on a topic of an engine room they are in, left or were removed from.
 * - A reader is in at most one group a night.
 */

export interface Topic {
  readonly kind: 'planet' | 'system';
  /** A library topic for a planet, a library system for a system. */
  readonly id: string;
}

/** The key a set of avoided topics holds: the kind and the library ID, so a planet and a system of one name stay apart. */
export const topicKey = (topic: Topic): string => `${topic.kind}:${topic.id}`;

/** One person matching may group: what they formed, and the topics they must not be grouped on again. */
export interface Reader {
  readonly accountId: string;
  /** Library topics of the factual planets they formed. */
  readonly planets: readonly string[];
  /** Library systems whose star they formed. */
  readonly systems: readonly string[];
  /** `topicKey`s of the engine rooms they are in, left or were removed from. */
  readonly avoided: ReadonlySet<string>;
}

/** What Social says of two people. Both are symmetric: `blocked` is true when either blocked the other. */
export interface Relations {
  friends(a: string, b: string): boolean;
  blocked(a: string, b: string): boolean;
}

export interface GroupingRules {
  /** `KS_MATCHMAKER_MIN_GROUP`. */
  readonly minGroup: number;
  /** `KS_MATCHMAKER_MAX_GROUP`. */
  readonly maxGroup: number;
  /** Changes who is chosen when more readers share a topic than a room holds, from one night to the next: the night's date. */
  readonly seed: string;
  /** Whether the library covers a topic: released supply the room can be about. */
  covered(topic: Topic): boolean;
  /** How close two systems are, 0 to 1 (`Catalogue.closeness`), or `undefined` when no score is held for the pair. */
  closeness(systemA: string, systemB: string): number | undefined;
}

export interface ProposedGroup {
  readonly topic: Topic;
  /** In a fixed order, ascending. */
  readonly accountIds: readonly string[];
}

/** 32-bit FNV-1a of a string: a cheap, stable order for a night, with no clock or crypto in the domain. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** The readers of one topic, in the night's order, that are not yet taken, covered by the library and not avoided. */
function gathered(kind: Topic['kind'], readers: readonly Reader[], rules: GroupingRules): Map<string, Reader[]> {
  const byTopic = new Map<string, Reader[]>();
  for (const reader of readers) {
    for (const id of new Set(kind === 'planet' ? reader.planets : reader.systems)) {
      const topic: Topic = { kind, id };
      if (reader.avoided.has(topicKey(topic)) || !rules.covered(topic)) continue;
      const list = byTopic.get(id);
      if (list === undefined) byTopic.set(id, [reader]);
      else list.push(reader);
    }
  }
  return byTopic;
}

/**
 * How near a system is to what its readers formed: the mean closeness between it and each other system a reader formed, over
 * the pairs the library holds a score for. This ranks systems that gather as many readers as each other; it never decides who
 * is grouped. No score at all is 0.
 */
function kinship(systemId: string, readers: readonly Reader[], rules: GroupingRules): number {
  const scores = readers
    .flatMap((reader) => reader.systems.filter((other) => other !== systemId))
    .flatMap((other) => {
      const score = rules.closeness(systemId, other);
      return score === undefined ? [] : [score];
    });
  return scores.length === 0 ? 0 : scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** Up to `maxGroup` readers, in order, leaving out anyone who is blocked with a reader already chosen. */
function pick(members: readonly Reader[], relations: Relations, maxGroup: number): Reader[] {
  const chosen: Reader[] = [];
  for (const member of members) {
    if (chosen.length >= maxGroup) break;
    if (chosen.some((other) => relations.blocked(other.accountId, member.accountId))) continue;
    chosen.push(member);
  }
  return chosen;
}

/** At least one pair that are not friends. */
function hasStrangers(group: readonly Reader[], relations: Relations): boolean {
  for (let at = 0; at < group.length; at++)
    for (let other = at + 1; other < group.length; other++)
      if (!relations.friends(group[at]!.accountId, group[other]!.accountId)) return true;
  return false;
}

/** Groups the readers for one night. See the file's header for the rules. */
export function groupReaders(
  readers: readonly Reader[],
  relations: Relations,
  rules: GroupingRules,
): readonly ProposedGroup[] {
  // The night's order decides who fills a full room, so it is the same whatever order the readers arrived in.
  const ordered = [...readers].sort(
    (a, b) =>
      fnv1a(`${rules.seed}\u0000${a.accountId}`) - fnv1a(`${rules.seed}\u0000${b.accountId}`) ||
      (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0),
  );
  const taken = new Set<string>();
  const groups: ProposedGroup[] = [];
  for (const kind of ['planet', 'system'] as const) {
    // A topic that could not make a group stays unable: taking readers away never makes a clique or a blocked pair go away.
    const failed = new Set<string>();
    for (;;) {
      const free = ordered.filter((reader) => !taken.has(reader.accountId));
      const candidates = [...gathered(kind, free, rules)]
        .filter(([id, members]) => !failed.has(id) && members.length >= rules.minGroup)
        .map(([id, members]) => ({
          id,
          members,
          // Only a system is ranked by closeness; a planet has no score.
          nearness: kind === 'system' ? kinship(id, members, rules) : 0,
        }))
        .sort(
          (a, b) =>
            b.members.length - a.members.length || b.nearness - a.nearness || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
        );
      const best = candidates[0];
      if (best === undefined) break;
      const group = pick(best.members, relations, rules.maxGroup);
      if (group.length < rules.minGroup || !hasStrangers(group, relations)) {
        failed.add(best.id);
        continue;
      }
      for (const member of group) taken.add(member.accountId);
      groups.push({ topic: { kind, id: best.id }, accountIds: group.map((member) => member.accountId).sort() });
    }
  }
  return groups;
}
