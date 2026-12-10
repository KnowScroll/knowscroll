import {
  MAX_PROPOSAL_OPERATIONS,
  canonicalLabel,
  formationEligible,
  proofSupports,
  proposalIssue,
  supportsFor,
  type FormationFacts,
  type GeographyProposal,
  type PlaceKind,
} from './policy.js';
import { activityChanges, type ActivityChange } from './quiet.js';

type Operation = GeographyProposal['operations'][number];
type CreationOperation = Extract<Operation, { key: string }>;
/** A change of one stored place's label back to its catalogue name. */
export type LabelCorrection = Extract<Operation, { kind: 'revise_label' }>;

/** Parents come before children, so any prefix of the creations is a valid proposal on its own. */
const CREATION_ORDER: readonly PlaceKind[] = ['system', 'star', 'planet', 'region'];
const CREATION_KIND = {
  system: 'create_system',
  star: 'establish_star',
  planet: 'form_planet',
  region: 'add_region',
} as const satisfies Record<PlaceKind, CreationOperation['kind']>;

const isCreation = (operation: Operation): operation is CreationOperation => 'key' in operation;
const creationRank = (operation: CreationOperation) =>
  CREATION_ORDER.findIndex((kind) => CREATION_KIND[kind] === operation.kind);

/** The places the formation rules already entitle and that are not established yet, parents first. */
export function dueCreations(facts: FormationFacts): CreationOperation[] {
  const known = new Set(facts.objects.map((place) => place.key));
  const candidates = [...facts.candidates].sort(
    (a, b) => CREATION_ORDER.indexOf(a.kind) - CREATION_ORDER.indexOf(b.kind),
  );
  const due: CreationOperation[] = [];
  for (const candidate of candidates) {
    const parentKnown = candidate.parentKey === 'universe' || known.has(candidate.parentKey);
    if (known.has(candidate.key) || !parentKnown || !candidate.labels.length) continue;
    const supports = supportsFor(facts, candidate);
    if (!formationEligible(facts, candidate, supports)) continue;
    known.add(candidate.key);
    due.push({
      kind: CREATION_KIND[candidate.kind],
      key: candidate.key,
      label: candidate.labels[0]!,
      truthStatus: 'factual',
      supportRefs: proofSupports(facts, candidate).map((support) => support.ref),
    });
  }
  return due;
}

/**
 * Stored places whose label is not their catalogue name (D-477): one that took the catalogue's one-line meaning as its label
 * before a place was only ever called by its name. Each is revised to the name, citing the support the place's own proof
 * cites. A place with no support to cite keeps what it has until something under it is read. Nothing is due once a place
 * carries its name, so the correction applies once. Pure.
 */
export function labelCorrections(facts: FormationFacts): LabelCorrection[] {
  const corrections: LabelCorrection[] = [];
  for (const place of facts.objects) {
    const name = canonicalLabel(facts, place);
    if (place.truthStatus !== 'factual' || name === undefined || place.label === name) continue;
    const proof = proofSupports(facts, place);
    if (!proof.length) continue;
    corrections.push({
      kind: 'revise_label',
      objectId: place.id,
      label: name,
      supportRefs: proof.map((support) => support.ref),
    });
  }
  return corrections;
}

/**
 * Whether the rules entitle a place that is not established yet. Only then is there anything for a
 * model to add (a route); without one a model call cannot change the outcome.
 */
export function placesDue(facts: FormationFacts): boolean {
  return dueCreations(facts).length > 0;
}

/**
 * The changes the rules require of places already stored, as the run and the quiet settle both apply them: names put right
 * (`labelCorrections`), then activity changes (`activityChanges`). A delta changes a stored place once, so the activity of a
 * place that needs its name put right is `deferred`: it is still due when the name is applied, and follows on the next run or
 * settle. Pure.
 */
export function placeChanges(facts: FormationFacts): {
  readonly labels: readonly LabelCorrection[];
  readonly activity: readonly ActivityChange[];
  readonly deferred: readonly ActivityChange[];
} {
  const labels = labelCorrections(facts);
  const renamed = new Set(labels.map((correction) => correction.objectId));
  const changes = activityChanges(facts);
  return {
    labels,
    activity: changes.filter((change) => !renamed.has(change.objectId)),
    deferred: changes.filter((change) => renamed.has(change.objectId)),
  };
}

/**
 * Everything the rules already require, as one proposal: due places (parents first, catalogue
 * names), then label corrections, then due activity changes. Pure. The caller still validates and applies it
 * exactly as it would a model proposal.
 */
export function requiredChanges(facts: FormationFacts): GeographyProposal {
  const { labels, activity } = placeChanges(facts);
  const operations = [...dueCreations(facts), ...labels, ...activity].slice(0, MAX_PROPOSAL_OPERATIONS);
  return { version: 'cartographer-proposal.v1', operations };
}

/** What the rules decided to apply, and where it came from. */
export interface FormationPlan {
  readonly proposal: GeographyProposal;
  /** `model`: as proposed. `model_with_rules`: the model's proposal plus what the rules require.
   * `rules`: the rules alone, because there was no usable proposal or it conflicted with them. */
  readonly source: 'model' | 'model_with_rules' | 'rules';
}

/**
 * A model proposal together with every change the rules require that it left out, creations first
 * (parents before children) and the rest after, as the proposal that would be applied if they agree.
 * It is not validated here. The operations of `proposal` keep their identity, so a finding on the
 * merged list can be traced back to the model's own operation. Returns `proposal` itself when the
 * rules require nothing more.
 */
export function mergeWithRules(proposal: GeographyProposal, facts: FormationFacts): GeographyProposal {
  const required = requiredChanges(facts);
  const proposedPlaces = new Set(proposal.operations.filter(isCreation).map((operation) => operation.key));
  const proposedActivity = new Set(
    proposal.operations.flatMap((operation) => (operation.kind === 'set_activity' ? [operation.objectId] : [])),
  );
  // A stored place takes one change per delta, so a correction waits for the next run when the model already changed the place.
  const proposedPlaceChanges = new Set(
    proposal.operations.flatMap((operation) =>
      operation.kind === 'set_activity' || operation.kind === 'revise_label' ? [operation.objectId] : [],
    ),
  );
  const missing = required.operations.filter((operation) => {
    if (isCreation(operation)) return !proposedPlaces.has(operation.key);
    if (operation.kind === 'revise_label') return !proposedPlaceChanges.has(operation.objectId);
    return operation.kind === 'set_activity' && !proposedActivity.has(operation.objectId);
  });
  if (!missing.length) return proposal;
  const all = [...proposal.operations, ...missing];
  return {
    ...proposal,
    operations: [
      ...all.filter(isCreation).sort((a, b) => creationRank(a) - creationRank(b)),
      ...all.filter((operation) => !isCreation(operation)),
    ],
  };
}

/**
 * A valid model proposal reconciled with what the rules require. Formation is decided by the rules,
 * never by a model's choice to omit something, so every required change the proposal left out is
 * added (places parents first). The model keeps what only it adds, such as routes. When the combination conflicts (two operations on one place) or does
 * not fit one delta, the rules are applied alone, still validated like any proposal.
 */
export function reconcileWithRules(proposal: GeographyProposal, facts: FormationFacts): FormationPlan {
  const combined = mergeWithRules(proposal, facts);
  if (combined === proposal) return { proposal, source: 'model' };
  if (combined.operations.length <= MAX_PROPOSAL_OPERATIONS && !proposalIssue(combined, facts))
    return { proposal: combined, source: proposal.operations.length === 0 ? 'rules' : 'model_with_rules' };
  return { proposal: requiredChanges(facts), source: 'rules' };
}
