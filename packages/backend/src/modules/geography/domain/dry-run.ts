import { dueCreations, placeChanges } from './formation.js';
import { MAX_PROPOSAL_OPERATIONS, type FormationFacts } from './policy.js';

/**
 * What one Cartographer run would do for one universe if it ran now (D-411).
 *
 * - `not_runnable`: the universe or its account is not active, or a Clear runs. No run would record anything.
 * - `recording_paused`: recording is paused, so a run is retired and records nothing new.
 * - `would_fail`: building the context throws a coded fault, so the job would fail and retry.
 * - `stops`: the run settles with no model call and applies nothing: the role is off, no context can be
 *   frozen, or nothing is due.
 * - `applies_rules`: the rules apply what is due with no model call: only names put right or activity changes, or a context
 *   too large for one model request.
 * - `calls_model`: places are due, or groups of stars wait for a name (#871), and the context fits one request, so the run
 *   asks the model. Code then applies everything due and groups every star no group holds.
 */
export type GeographyDryRunAction =
  'not_runnable' | 'recording_paused' | 'would_fail' | 'stops' | 'applies_rules' | 'calls_model';

/**
 * What the run's row would hold afterwards. `outcome` is exactly the code a real run records
 * (`geography.runs.outcome`): `no_changes`, `disabled`, `no_support_yet`, `no_trusted_support`,
 * `coverage_limit`, `coverage_authority_changed`, `structure_limit`, `context_too_large`, `applied_by_rules`,
 * `applied_by_rules_context_limit`. It is null when the model's answer decides it (`applied`, `applied_with_rules`
 * or `applied_by_rules`).
 */
export interface GeographyWouldRecord {
  readonly status: 'insufficient' | 'accepted';
  readonly outcome: string | null;
}

/** What preparing a context found, as counts, when one could be frozen. */
export interface GeographyPreparedFacts {
  /** The facts the rules read. They carry labels and ids; the report never shows them. */
  readonly formation: FormationFacts;
  /** Topics the evaluation read: the dirty topics, their neighbours and the topics of due places. */
  readonly topicsEvaluated: number;
  /** Distinct (topic, facet, unit) keys probed. */
  readonly candidateKeys: number;
  /** Witnesses (exposure-level references) the frozen context holds. */
  readonly witnessesHeld: number;
  /** Distinct supports the catalogue and truth checks accept. */
  readonly supportKeys: number;
  /** Keys were probed and none is current trusted support. */
  readonly nothingTrusted: boolean;
  readonly contextBytes: number;
  /** How many items one model request would hold, or `too_large` when the context does not fit one. */
  readonly modelItems: number | 'too_large';
  /** Superclusters and clusters the run would ask the model to name (#871): those its stars would form or join. */
  readonly groupsToName: number;
}

/** The facts the report is made from. */
export interface GeographyDryRunFacts {
  readonly gate: 'open' | 'not_runnable' | 'recording_paused';
  readonly roleEnabled: boolean;
  /** The places and the routes and aliases stored, when the gate is open. */
  readonly places: number | undefined;
  readonly routes: number | undefined;
  /** Why no context was prepared, as the code a run records (`no_support_yet`, `coverage_limit`, ...). */
  readonly refusal: string | undefined;
  readonly prepared: GeographyPreparedFacts | undefined;
  /** A coded fault building the context threw, such as `GEOGRAPHY_WITNESS_AUTHORITY`. */
  readonly failureCode: string | undefined;
}

export interface GeographyDryRunReport {
  readonly trigger: 'reading';
  readonly action: GeographyDryRunAction;
  readonly wouldRecord: GeographyWouldRecord | null;
  readonly wouldCallModel: boolean;
  readonly roleEnabled: boolean;
  readonly failureCode: string | null;
  readonly places: number | null;
  readonly routes: number | null;
  readonly references: {
    /** Topics the evaluation read. */
    readonly topicsEvaluated: number | null;
    /** Distinct (topic, facet, unit) keys probed. */
    readonly candidateKeys: number | null;
    /** Witnesses the frozen context holds. */
    readonly witnessesHeld: number | null;
    /** Distinct supports accepted. */
    readonly supportKeys: number | null;
  };
  readonly due: {
    readonly system: number;
    readonly star: number;
    readonly planet: number;
    readonly region: number;
    readonly total: number;
    /** What one delta applies: at most 32 operations, creations first. */
    readonly appliedByNextRun: number;
  };
  readonly activityChanges: { readonly toQuiet: number; readonly toActive: number };
  /**
   * Stored places whose label is not their catalogue name (D-476). The run puts each right, with no model call, and
   * `activityDeferred` counts the activity changes of those same places that wait for the next run, because a delta changes a
   * place once.
   */
  readonly nameCorrections: { readonly total: number; readonly activityDeferred: number };
  readonly contextBytes: number | null;
  readonly modelItems: number | null;
  /** Superclusters and clusters the run would ask the model to name. */
  readonly groupsToName: number | null;
}

const DUE_KIND = {
  create_system: 'system',
  establish_star: 'star',
  form_planet: 'planet',
  add_region: 'region',
} as const;

const stops = (outcome: string): Pick<GeographyDryRunReport, 'action' | 'wouldRecord'> => ({
  action: 'stops',
  wouldRecord: { status: 'insufficient', outcome },
});

/**
 * The order `makeRunCartographer` decides in: the gate, the switch, a fault, no context, due places or groups to name,
 * activity, nothing.
 */
function decide(
  facts: GeographyDryRunFacts,
  dueTotal: number,
  activityTotal: number,
): Pick<GeographyDryRunReport, 'action' | 'wouldRecord'> {
  if (facts.gate !== 'open') return { action: facts.gate, wouldRecord: null };
  if (!facts.roleEnabled) return stops('disabled');
  if (facts.failureCode !== undefined) return { action: 'would_fail', wouldRecord: null };
  if (facts.refusal !== undefined) return stops(facts.refusal);
  const modelItems = facts.prepared?.modelItems;
  const modelWanted = dueTotal > 0 || (facts.prepared?.groupsToName ?? 0) > 0;
  if (modelWanted && modelItems === 'too_large')
    return dueTotal + activityTotal > 0
      ? { action: 'applies_rules', wouldRecord: { status: 'accepted', outcome: 'applied_by_rules_context_limit' } }
      : stops('context_limit');
  if (modelWanted) return { action: 'calls_model', wouldRecord: { status: 'accepted', outcome: null } };
  if (activityTotal > 0)
    return { action: 'applies_rules', wouldRecord: { status: 'accepted', outcome: 'applied_by_rules' } };
  return stops(facts.prepared?.nothingTrusted ? 'no_trusted_support' : 'no_changes');
}

/**
 * Shapes the dry run's facts into the report an operator may paste into a public issue: counts and codes, never a
 * label, title, topic, unit or support reference. Pure. `wouldRecord.outcome` is the code a real run records.
 */
export function shapeGeographyDryRun(facts: GeographyDryRunFacts): GeographyDryRunReport {
  const { prepared } = facts;
  const due = prepared === undefined ? [] : dueCreations(prepared.formation);
  const stored = prepared === undefined ? undefined : placeChanges(prepared.formation);
  const changes = stored?.activity ?? [];
  const names = stored?.labels ?? [];
  const byKind = { system: 0, star: 0, planet: 0, region: 0 };
  for (const operation of due) byKind[DUE_KIND[operation.kind]] += 1;
  const decided = decide(facts, due.length, changes.length + names.length);
  return {
    trigger: 'reading',
    ...decided,
    wouldCallModel: decided.action === 'calls_model',
    roleEnabled: facts.roleEnabled,
    failureCode: facts.failureCode ?? null,
    places: facts.places ?? null,
    routes: facts.routes ?? null,
    references: {
      topicsEvaluated: prepared?.topicsEvaluated ?? null,
      candidateKeys: prepared?.candidateKeys ?? null,
      witnessesHeld: prepared?.witnessesHeld ?? null,
      supportKeys: prepared?.supportKeys ?? null,
    },
    due: {
      ...byKind,
      total: due.length,
      appliedByNextRun: Math.min(due.length + names.length + changes.length, MAX_PROPOSAL_OPERATIONS),
    },
    activityChanges: {
      toQuiet: changes.filter((change) => change.state === 'quiet').length,
      toActive: changes.filter((change) => change.state === 'active').length,
    },
    nameCorrections: { total: names.length, activityDeferred: stored?.deferred.length ?? 0 },
    contextBytes: prepared?.contextBytes ?? null,
    modelItems: typeof prepared?.modelItems === 'number' ? prepared.modelItems : null,
    groupsToName: prepared?.groupsToName ?? null,
  };
}
