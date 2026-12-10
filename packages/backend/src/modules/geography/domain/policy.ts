import { z } from 'zod';
/** Experimental passive-formation thresholds, not claims of knowledge or permanent product constants. */
export const GEOGRAPHY_POLICY = 'geography-passive.v1' as const;
export const FORMATION = { systemUnits: 2, planetUnits: 3, planetFacets: 2, quietAfterDays: 30 } as const;
/** One delta carries at most this many operations on the wire. */
export const MAX_PROPOSAL_OPERATIONS = 32;
const Label = z.string().min(1).max(160);
const Ref = z.string().min(1).max(240);
const Supported = { supportRefs: z.array(Ref).min(1).max(100) };
const Creation = { key: Ref, label: Label, truthStatus: z.enum(['factual', 'hypothetical']), ...Supported };
export const GeographyProposalSchema = z.strictObject({
  version: z.literal('cartographer-proposal.v1'),
  operations: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('create_system'), ...Creation }),
        z.strictObject({ kind: z.literal('establish_star'), ...Creation }),
        z.strictObject({ kind: z.literal('form_planet'), ...Creation }),
        z.strictObject({ kind: z.literal('add_region'), ...Creation }),
        z.strictObject({ kind: z.literal('connect_route'), fromKey: Ref, toKey: Ref, ...Supported }),
        z.strictObject({ kind: z.literal('revise_label'), objectId: z.uuid(), label: Label, ...Supported }),
        z.strictObject({
          kind: z.literal('set_activity'),
          objectId: z.uuid(),
          state: z.enum(['active', 'quiet']),
          ...Supported,
        }),
        z.strictObject({
          kind: z.literal('withdraw_relation'),
          relationId: z.uuid(),
          reason: z.literal('organisation_correction'),
          ...Supported,
        }),
      ]),
    )
    .max(MAX_PROPOSAL_OPERATIONS),
  /**
   * Names for the groups of stars the context's `groups` items ask about (#871, D-446), each by the group's key. They are not
   * operations: no delta carries them, and code checks each at settle and uses another name for any it refuses.
   */
  groupNames: z
    .array(z.strictObject({ key: Ref, name: Label }))
    .max(64)
    .optional(),
});
export type GeographyProposal = z.infer<typeof GeographyProposalSchema>;
export type PlaceKind = 'system' | 'star' | 'planet' | 'region';
export interface Candidate {
  readonly key: string;
  readonly id: string;
  readonly kind: PlaceKind;
  readonly conceptId: string;
  readonly parentKey: string;
  readonly truthStatus: 'factual' | 'hypothetical';
  readonly labels: readonly string[];
}
export interface Place extends Candidate {
  readonly label: string;
  readonly objectRevision: number;
  readonly originTransitionId: string;
  readonly activity:
    | { readonly availability: 'available'; readonly state: 'active' | 'quiet' }
    | { readonly availability: 'unavailable' };
}
export interface Route {
  readonly id: string;
  readonly fromKey: string;
  readonly toKey: string;
  readonly truthStatus: 'factual' | 'hypothetical';
  readonly relationRevision: number;
  readonly originTransitionId: string;
  readonly status: 'current' | 'withdrawn';
}
export interface Support {
  readonly ref: string;
  readonly topicId: string;
  readonly facetId: string;
  readonly explanationUnitId: string;
  readonly truthStatus: 'factual';
  readonly activatedAt: string;
}
export interface Concept {
  readonly id: string;
  readonly parent: string | null;
  readonly facets: readonly string[];
  /**
   * The formation thresholds this node sets where they are not the defaults (D-419): present only then, so a catalogue that never
   * changed them freezes the same facts as before. A system sets `systemUnits`; a topic sets `planetUnits` and `planetFacets`.
   */
  readonly policy?: { readonly systemUnits?: number; readonly planetUnits?: number; readonly planetFacets?: number };
}
export interface FormationFacts {
  readonly catalogue: readonly Concept[];
  readonly supports: readonly Support[];
  readonly candidates: readonly Candidate[];
  readonly objects: readonly Place[];
  readonly routes: readonly Route[];
  readonly evaluatedAt: string;
  readonly completeness: 'not_asserted';
  /**
   * When the newest support under a stored system or star was last seen, by place key, for the facts of an incremental
   * evaluation (D-416). A system's supports are those of every topic under it, and a run reads only the topics it
   * evaluates, so the newest support it did not read is carried here instead of being forgotten. Absent for a place
   * with none, and for the whole-catalogue facts older contexts hold.
   */
  readonly carriedSupportAt?: Readonly<Record<string, string>>;
  /**
   * Keys of stored planets and regions that were read beside the evaluated topics, one key of each facet, so a route can join them.
   * Their supports are a sample, not their topic's evaluation: they never change activity and never get a schedule from it.
   */
  readonly contextOnly?: readonly string[];
}
/**
 * The only name a place is called by (D-478): its catalogue name. The current candidate carries it first, and a place whose
 * candidate is gone (a retired topic) keeps the name it was stored with. A stored place may still list the catalogue's one-line
 * meaning after its name, from before a candidate offered the name alone; that entry is never a label.
 */
export function canonicalLabel(f: FormationFacts, place: Pick<Candidate, 'key' | 'labels'>): string | undefined {
  return (f.candidates.find((c) => c.key === place.key) ?? place).labels[0];
}
export const semanticKey = (kind: PlaceKind, conceptId: string, truthStatus = 'factual') =>
  `${kind}:${conceptId}:${truthStatus}`;
export function supportsFor(f: FormationFacts, c: Candidate): readonly Support[] {
  const topic = f.catalogue.find((t) => t.id === c.conceptId);
  if (c.kind === 'system' || c.kind === 'star')
    return f.supports.filter((s) => f.catalogue.find((t) => t.id === s.topicId)?.parent === c.conceptId);
  if (c.kind === 'region')
    return f.supports.filter(
      (s) => s.facetId === c.conceptId && f.catalogue.some((t) => t.facets.includes(c.conceptId) && t.id === s.topicId),
    );
  return topic ? f.supports.filter((s) => s.topicId === topic.id && topic.facets.includes(s.facetId)) : [];
}
/**
 * How many support references one operation cites. A place can stand on hundreds of supports; its operation names enough of
 * them to prove it (the newest of each facet, then the newest of each distinct unit, then the newest of the rest) and no more,
 * so a delta of 32 operations stays within the 64 KiB a stored proposal may hold and each place's references within the 100
 * its row allows. An operation of a place with this many supports or fewer cites all of them, in the order they were read.
 */
export const PROOF_REFS = 20;

const newestFirst = (a: Support, b: Support) =>
  Date.parse(b.activatedAt) - Date.parse(a.activatedAt) || a.ref.localeCompare(b.ref);

/**
 * The supports an operation on `c` cites: `supportsFor`, cut to `PROOF_REFS` by the rule above when there are more. A cut proof
 * still holds what the rules need: a planet keeps the newest support of each facet (its regions and its facet variety) and then
 * enough distinct units; a system and a star keep the newest support of the newest distinct units; every place keeps its newest
 * support, which is what decides its activity. Pure and deterministic.
 */
export function proofSupports(f: FormationFacts, c: Candidate, limit = PROOF_REFS): readonly Support[] {
  const all = supportsFor(f, c);
  if (all.length <= limit) return all;
  const chosen: Support[] = [];
  const taken = new Set<string>();
  const take = (support: Support) => {
    if (chosen.length >= limit || taken.has(support.ref)) return;
    taken.add(support.ref);
    chosen.push(support);
  };
  const ranked = [...all].sort(newestFirst);
  const firstOf = (key: (support: Support) => string) => {
    const seen = new Set<string>();
    for (const support of ranked) {
      const k = key(support);
      if (seen.has(k)) continue;
      seen.add(k);
      take(support);
    }
  };
  if (c.kind === 'planet') firstOf((support) => support.facetId);
  if (c.kind !== 'region') firstOf((support) => support.explanationUnitId);
  for (const support of ranked) take(support);
  return chosen;
}

/** Distinct canonical explanation identity, never witness rows, variants, tags, scores or refcounts. */
export function formationEligible(f: FormationFacts, c: Candidate, subset = supportsFor(f, c)): boolean {
  if (c.truthStatus !== 'factual') return false;
  const supports = subset.filter((s) => supportsFor(f, c).some((x) => x.ref === s.ref));
  const units = new Set(supports.map((s) => s.explanationUnitId)).size;
  const concept = f.catalogue.find((t) => t.id === c.conceptId);
  if (c.kind === 'system' || c.kind === 'star')
    return concept?.parent === null && units >= (concept.policy?.systemUnits ?? FORMATION.systemUnits);
  if (c.kind === 'planet')
    return (
      concept !== undefined &&
      concept.parent !== null &&
      units >= (concept.policy?.planetUnits ?? FORMATION.planetUnits) &&
      new Set(supports.map((s) => s.facetId)).size >= (concept.policy?.planetFacets ?? FORMATION.planetFacets)
    );
  return units >= 1;
}
/** How long a place may go without new support before it is quiet. Inactivity never removes a place. */
export const QUIET_AFTER_MS = FORMATION.quietAfterDays * 86400000;
/**
 * When the newest support under a place was activated, as epoch milliseconds; absent when no support was read under it. A
 * system's and a star's is the newest of what the facts hold and what an earlier evaluation carried for it
 * (`carriedSupportAt`), so reading one topic never makes the system look older than reading of another topic under it. A
 * carried time is never a support by itself: with nothing read under the place there is nothing to cite for a change, so the
 * place keeps its activity until something under it is read (the same answer the whole catalogue gives when no support is
 * trusted).
 */
export function latestSupportAt(f: FormationFacts, c: Candidate): number | undefined {
  const read = supportsFor(f, c)
    .map((s) => Date.parse(s.activatedAt))
    .sort((a, b) => b - a)[0];
  if (read === undefined) return undefined;
  const carried = c.kind === 'system' || c.kind === 'star' ? f.carriedSupportAt?.[c.key] : undefined;
  return carried === undefined ? read : Math.max(read, Date.parse(carried));
}
export function activityFor(f: FormationFacts, c: Candidate): 'active' | 'quiet' | undefined {
  const latest = latestSupportAt(f, c);
  return latest === undefined ? undefined : Date.parse(f.evaluatedAt) - latest > QUIET_AFTER_MS ? 'quiet' : 'active';
}
/**
 * The first operation that makes a proposal invalid, and why. Operations depend on the ones before
 * them, so the shortest failing prefix ends at the culprit. The repair names that operation, which a
 * whole-proposal code cannot.
 */
export function proposalFault(
  proposal: GeographyProposal,
  f: FormationFacts,
): { readonly code: string; readonly operation: number } | undefined {
  const code = proposalIssue(proposal, f);
  if (code === undefined) return undefined;
  const failing = proposal.operations.findIndex((_operation, index) =>
    proposalIssue({ ...proposal, operations: proposal.operations.slice(0, index + 1) }, f),
  );
  return { code, operation: Math.max(failing, 0) };
}
/** Simulate the complete proposal before any write. Parent additions are ordered explicit operations. */
export function proposalIssue(proposal: GeographyProposal, f: FormationFacts): string | undefined {
  const objects = new Map(f.objects.map((o) => [o.key, o] as const));
  const ids = new Set(f.objects.map((o) => o.id)),
    touched = new Set<string>();
  const routes = new Map(f.routes.map((r) => [r.id, r]));
  for (const op of proposal.operations) {
    if (new Set(op.supportRefs).size !== op.supportRefs.length) return 'duplicate_support';
    const selected = op.supportRefs.map((ref) => f.supports.find((s) => s.ref === ref));
    if (selected.some((s) => !s)) return 'support_authority';
    const supports = selected.filter((s): s is Support => s !== undefined);
    if ('key' in op) {
      const c = f.candidates.find((c) => c.key === op.key);
      if (!c) return 'unknown_candidate';
      if (op.truthStatus !== 'factual' || c.truthStatus !== 'factual') return 'unsupported_truth';
      const kind = { create_system: 'system', establish_star: 'star', form_planet: 'planet', add_region: 'region' }[
        op.kind
      ];
      if (c.kind !== kind || objects.has(c.key) || ids.has(c.id) || touched.has(c.key)) return 'identity_conflict';
      if (!c.labels.includes(op.label)) return 'label_authority';
      if (!formationEligible(f, c, supports)) return 'formation_support';
      const parent = objects.get(c.parentKey);
      if (c.kind === 'system') {
        if (c.parentKey !== 'universe') return 'hierarchy';
      } else if (
        !parent ||
        parent.truthStatus !== c.truthStatus ||
        parent.kind !== (c.kind === 'region' ? 'planet' : 'system')
      )
        return 'hierarchy';
      if (c.kind === 'planet' && f.catalogue.find((t) => t.id === c.conceptId)?.parent !== parent?.conceptId)
        return 'grouping';
      if (c.kind === 'region' && !f.catalogue.find((t) => t.id === parent?.conceptId)?.facets.includes(c.conceptId))
        return 'grouping';
      objects.set(c.key, {
        ...c,
        label: op.label,
        objectRevision: 0,
        originTransitionId: 'pending',
        activity: { availability: 'unavailable' },
      });
      ids.add(c.id);
      touched.add(c.key);
    } else if (op.kind === 'connect_route') {
      const a = objects.get(op.fromKey),
        b = objects.get(op.toKey);
      if ((a && a.truthStatus !== 'factual') || (b && b.truthStatus !== 'factual')) return 'unsupported_truth';
      if (
        !a ||
        !b ||
        a.kind !== 'planet' ||
        b.kind !== 'planet' ||
        a.key === b.key ||
        a.parentKey !== b.parentKey ||
        a.truthStatus !== b.truthStatus
      )
        return 'route_authority';
      if (!supports.some((s) => s.topicId === a.conceptId) || !supports.some((s) => s.topicId === b.conceptId))
        return 'support_authority';
      const key = [a.key, b.key].sort().join('|');
      if (touched.has(key) || [...routes.values()].some((r) => [r.fromKey, r.toKey].sort().join('|') === key))
        return 'identity_conflict';
      touched.add(key);
      routes.set(key, {
        id: key,
        fromKey: a.key,
        toKey: b.key,
        truthStatus: a.truthStatus,
        relationRevision: 0,
        originTransitionId: 'pending',
        status: 'current',
      });
    } else if (op.kind === 'withdraw_relation') {
      const r = routes.get(op.relationId);
      if (!r || r.status !== 'current' || touched.has(r.id)) return 'relation_authority';
      const endpoints = [objects.get(r.fromKey), objects.get(r.toKey)];
      if (endpoints.some((o) => o && o.truthStatus !== 'factual')) return 'unsupported_truth';
      if (
        endpoints.some((o) => !o || o.truthStatus !== 'factual') ||
        !endpoints.every((o) => supports.some((s) => s.topicId === o?.conceptId))
      )
        return 'support_authority';
      touched.add(r.id);
      routes.set(r.id, { ...r, status: 'withdrawn' });
    } else {
      const o = [...objects.values()].find((o) => o.id === op.objectId);
      if (o && o.truthStatus !== 'factual') return 'unsupported_truth';
      if (!o || touched.has(o.key)) return 'identity_conflict';
      if (!supports.some((s) => supportsFor(f, o).some((x) => x.ref === s.ref))) return 'support_authority';
      if (op.kind === 'revise_label' && op.label !== canonicalLabel(f, o)) return 'label_authority';
      if (op.kind === 'revise_label' && o.label === op.label) return 'no_effect';
      if (op.kind === 'set_activity' && o.activity.availability === 'available' && o.activity.state === op.state)
        return 'no_effect';
      if (op.kind === 'set_activity' && activityFor(f, o) !== op.state) return 'activity_authority';
      touched.add(o.key);
    }
  }
  return undefined;
}
