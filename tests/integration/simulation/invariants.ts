import { sql } from 'kysely';
import type { ComposerDecision } from '@knowscroll/backend/modules/composer';
import { releaseOneSnapshot } from '../support/release-one.js';

/** The catalogue of the library plan (release 1, frozen), which the lab's database seeds; the plan in code has grown past it (D-481). */
const CONCEPTS = releaseOneSnapshot().all();
import { unsettledJobs } from './collect.js';
import { NO_GROUPS, type FormationPoint, type GroupView } from './model.js';
import type { PersonaResult } from './run.js';
import type { SimWorld } from './world.js';

export type InvariantId = 'I1' | 'I2' | 'I3' | 'I4' | 'I5' | 'I6';

export const INVARIANTS: Readonly<Record<InvariantId, { readonly name: string; readonly statement: string }>> = {
  I1: {
    name: 'no repeat while something unseen exists',
    statement:
      'A system-chosen offer never repeats an explanation the person has already met, in either format, while an unseen eligible one exists.',
  },
  I2: {
    name: 'formation',
    statement:
      'When a person qualified enough distinct explanations whose reading proved their facet, the system or planet forms within a bounded number of drains; no Geography run settles an insufficient outcome other than no_changes, disabled or no_support_yet while the person has trusted supports; no_support_yet appears only for a person with no coverage references; and no system forms from fewer than two such units.',
  },
  I3: {
    name: 'work completes',
    statement:
      'No job handler throws (even one a retry recovers), no job is left unfinished or dead-lettered whatever its payload names, no Planner or Cartographer run is held queued, and every drain settles.',
  },
  I4: {
    name: 'only real encounters create evidence',
    statement:
      "Evidence exists only for encounters the person activated and reported; play, offers, buffers, demand, a pause and another person never create it or change the person's evidence, places, offers, plans or demand, and a reading is qualified exactly when it should be.",
  },
  I5: {
    name: 'bounded cost',
    statement:
      'Composer decisions per move, and Geography and Planner runs per activity change, stay within the stated bounds.',
  },
  I6: {
    name: 'groups',
    statement:
      "Once a drain has settled, every system of the person is in exactly one cluster; a star never changes cluster and a cluster never changes supercluster; a group's name changes only when its star count grew; and the person's stored visit copy holds none of their group names or ids.",
  },
};

/** One thing a persona's run did that an invariant forbids. `code` is stable; `detail` says why. */
export interface Violation {
  readonly invariant: InvariantId;
  readonly code: string;
  readonly persona: string;
  readonly message: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

/** Why an already-met explanation reached an offer while an unseen one was left out, read from the stored decision. */
export type RepeatCause =
  'exploration_draw' | 'format_sticky' | 'soft_penalty' | 'retrieval' | 'other_exclusion' | 'unknown';

/**
 * The `insufficient` outcomes a run may settle while the person holds trusted supports: nothing is due, the role is off, or
 * there is no support yet (which separately requires that the person has no references). Every other outcome says the
 * supports could not be used (a limit, a moved authority, an unreadable context, or `no_trusted_support`: the topics a run
 * evaluated held references and none was trusted), which must not happen to a reader the lab knows has them. A run evaluates
 * the topics whose support changed (D-416), so the lab, which never withdraws content, expects none of these.
 */
const SETTLED_WITHOUT_SUPPORT_CLAIM = ['no_changes', 'disabled', 'no_support_yet'];

/** Planet formation needs this many distinct units over this many facets, a system this many units (policy.ts of Geography). */
const FORMATION = { systemUnits: 2, planetUnits: 3, planetFacets: 2 } as const;

export async function evaluate(
  world: SimWorld,
  result: PersonaResult,
  results: readonly PersonaResult[],
): Promise<Violation[]> {
  return [
    ...(await repeatsWhileUnseen(world, result)),
    ...formation(world, result),
    ...workCompletes(result, results),
    ...onlyRealEncounters(world, result),
    ...boundedCost(world, result),
    ...groupViolations(result.run.spec.id, result.run.formation),
  ];
}

// --- I1 -----------------------------------------------------------------------------------------------------------

async function repeatsWhileUnseen(world: SimWorld, result: PersonaResult): Promise<Violation[]> {
  const { run } = result;
  const violations: Violation[] = [];
  for (const move of run.moves) {
    // A region or a link the person opened is their own ask for that place, not a subject the system chose.
    if (move.status !== 'ready' || (move.move !== 'discover' && move.move !== 'vertical') || move.unseenLeftOut === 0)
      continue;
    for (const [slot, offer] of move.offers.entries()) {
      if (!offer.alreadyMet) continue;
      const { cause, candidates } = await repeatCause(world, move, slot);
      violations.push({
        invariant: 'I1',
        code: 'met_offered_while_unseen_left',
        persona: run.spec.id,
        message: `${run.spec.id} was offered ${offer.unitId} (${offer.kind}, slot ${String(slot)}) at move ${String(move.index)}, a unit it had already met, while ${String(move.unseenLeftOut)} unseen units were left out of the answer (${cause}; the decision evaluated ${String(candidates.ofFormat)} ${offer.kind} candidates, ${String(candidates.total)} in all).`,
        detail: {
          move: move.index,
          slot,
          unit: offer.unitId,
          kind: offer.kind,
          unseenLeftOut: move.unseenLeftOut,
          cause,
          // What retrieval handed the decision: whether it was capped is read from these, not from the library's size.
          candidatesOfFormat: candidates.ofFormat,
          candidatesEvaluated: candidates.total,
        },
      });
    }
  }
  return violations;
}

/** Why a met unit reached the offer, and how many candidates the decision evaluated (the offered format's, and all). */
interface RepeatAnalysis {
  readonly cause: RepeatCause;
  readonly candidates: { readonly ofFormat: number; readonly total: number };
}

async function repeatCause(
  world: SimWorld,
  move: PersonaResult['run']['moves'][number],
  slot: number,
): Promise<RepeatAnalysis> {
  const none = { ofFormat: 0, total: 0 };
  if (move.decisionId === undefined) return { cause: 'unknown', candidates: none };
  const row = (
    await sql<{
      payload: ComposerDecision;
    }>`select payload from composer.decisions where id = ${move.decisionId}::uuid`.execute(world.geo.database.db)
  ).rows[0];
  if (!row) return { cause: 'unknown', candidates: none };
  const decision = row.payload;
  const offer = move.offers[slot]!;
  const candidates = {
    ofFormat: decision.evaluations.filter(
      (evaluation) => world.library.ofAsset(evaluation.assetId)?.kind === offer.kind,
    ).length,
    total: decision.evaluations.length,
  };
  const analysed = (cause: RepeatCause): RepeatAnalysis => ({ cause, candidates });
  // Every cause below says "nothing excluded the met unit". That is only true if the decision evaluated this very asset
  // as eligible, so it is checked first, whatever route the offer took.
  const offered = decision.evaluations.find((evaluation) => evaluation.assetId === offer.assetId);
  if (offered === undefined || !offered.eligible) return analysed('unknown');
  if (slot === 0 && decision.exploration.branch === 'explore')
    return analysed(
      decision.exploration.pool.some((ref) => ref.assetId === offer.assetId) ? 'exploration_draw' : 'unknown',
    );
  const met = new Set(move.metBefore);
  const unseen = decision.evaluations.filter((evaluation) => !met.has(evaluation.explanationUnitId));
  const unseenEligible = unseen.filter((evaluation) => evaluation.eligible);
  if (unseenEligible.length > 0) {
    // The first slot of a ranked decision is its highest score, so an eligible unseen unit scoring higher is not a
    // soft penalty at work but something the lab does not understand, and it must not be absorbed.
    if (slot === 0 && unseenEligible.some((evaluation) => evaluation.score > offered.score)) return analysed('unknown');
    return analysed('soft_penalty');
  }
  if (unseen.length === 0) return analysed('retrieval');
  if (unseen.every((evaluation) => evaluation.exclusions.includes('format_sticky'))) return analysed('format_sticky');
  return analysed('other_exclusion');
}

// --- I2 -----------------------------------------------------------------------------------------------------------

function formation(world: SimWorld, result: PersonaResult): Violation[] {
  const { run, db } = result;
  const violations: Violation[] = [];
  const persona = run.spec.id;
  // Units the person qualified and whose reading met what their facet needs, with the evidence rules' own answer. Only
  // reading that was recorded counts. A Reel watched to 90% qualifies and proves nothing, so nothing is owed for it.
  const qualified = new Map<string, { scroll: boolean; reel: boolean }>();
  for (const encounter of run.encounters) {
    if (encounter.qualification !== 'qualified' || !encounter.provesFacet) continue;
    const entry = qualified.get(encounter.offer.unitId) ?? { scroll: false, reel: false };
    if (encounter.offer.kind === 'scroll') entry.scroll = true;
    else entry.reel = true;
    qualified.set(encounter.offer.unitId, entry);
  }
  const systemOf = (topicId: string) => CONCEPTS.find((concept) => concept.id === topicId)!.parent!;
  const places = new Set(db.places);
  // A system forms from two distinct qualified units under it, in either format (the equal-status rule).
  const bySystem = new Map<string, { all: string[]; scrollOnly: string[] }>();
  for (const [unitId, formats] of qualified) {
    const system = systemOf(world.library.unit(unitId).topicId);
    const entry = bySystem.get(system) ?? { all: [], scrollOnly: [] };
    entry.all.push(unitId);
    if (formats.scroll) entry.scrollOnly.push(unitId);
    bySystem.set(system, entry);
  }
  for (const [system, units] of bySystem) {
    if (units.all.length < FORMATION.systemUnits || places.has(`system:${system}:factual`)) continue;
    const onlyWithReels = units.scrollOnly.length < FORMATION.systemUnits;
    // Whether Personal Context holds any reference or trusted support under the system's topics at all.
    const topicsOfSystem = CONCEPTS.filter((concept) => concept.parent === system).map((concept) => concept.id);
    const referencesUnderSystem = topicsOfSystem.filter((topic) => db.referenceTopics.includes(topic)).length;
    const supportsUnderSystem = topicsOfSystem.filter((topic) => db.supportTopics.includes(topic)).length;
    violations.push({
      invariant: 'I2',
      code: 'system_not_formed',
      persona,
      message: `${persona} qualified ${String(units.all.length)} distinct units under ${system}${onlyWithReels ? ` (${String(units.all.length - units.scrollOnly.length)} only as a Reel)` : ''} but no system formed after ${String(result.settleDrains)} settling drains.`,
      detail: { system, units: units.all, onlyWithReels, referencesUnderSystem, supportsUnderSystem },
    });
  }
  // A planet needs three distinct units over two facets of its topic. A qualified unit proves its facet in either format:
  // the lab's Reels are watched through, so their coverage binds the unit's facet as the Scroll's does (D-421).
  const byTopic = new Map<string, string[]>();
  for (const unitId of qualified.keys()) {
    const topic = world.library.unit(unitId).topicId;
    byTopic.set(topic, [...(byTopic.get(topic) ?? []), unitId]);
  }
  for (const [topic, units] of byTopic) {
    const facets = new Set(units.map((unitId) => world.library.unit(unitId).facetId));
    if (units.length < FORMATION.planetUnits || facets.size < FORMATION.planetFacets) continue;
    if (places.has(`planet:${topic}:factual`)) continue;
    violations.push({
      invariant: 'I2',
      code: 'planet_not_formed',
      persona,
      message: `${persona} qualified ${String(units.length)} distinct units over ${String(facets.size)} facets of ${topic} but no planet formed after ${String(result.settleDrains)} settling drains.`,
      detail: { topic, units },
    });
  }
  // And nothing forms from reading that proved nothing: a system needs two units that did.
  for (const key of places) {
    const system = /^system:(.+):factual$/.exec(key)?.[1];
    if (system === undefined) continue;
    const proven = bySystem.get(system)?.all.length ?? 0;
    if (proven >= FORMATION.systemUnits) continue;
    violations.push({
      invariant: 'I2',
      code: 'system_formed_without_proof',
      persona,
      message: `${persona}: ${system} formed from ${String(proven)} unit(s) whose reading proved a facet, fewer than the ${String(FORMATION.systemUnits)} a system needs.`,
      detail: { system, proven },
    });
  }
  violations.push(...settledOutcomeViolations(persona, run.formation));
  return violations;
}

/**
 * What Geography may settle, run by run, read from the formation points the lab took after each step. A step's runs are
 * judged against what the person already held when the step began (references and supports only grow), so a run that
 * legitimately settled before the reading was projected is not blamed for what arrived later in the same step.
 */
export function settledOutcomeViolations(persona: string, points: readonly FormationPoint[]): Violation[] {
  const violations: Violation[] = [];
  const start: FormationPoint = {
    encounter: 0,
    systems: 0,
    planets: 0,
    regions: 0,
    trustedSupports: 0,
    references: 0,
    insufficientOutcomes: {},
    groups: NO_GROUPS,
  };
  for (const [index, after] of points.entries()) {
    const before = index === 0 ? start : points[index - 1]!;
    for (const [outcome, count] of Object.entries(after.insufficientOutcomes)) {
      if (count <= (before.insufficientOutcomes[outcome] ?? 0)) continue;
      if (outcome === 'no_support_yet' && before.references > 0)
        violations.push({
          invariant: 'I2',
          code: 'no_support_yet_with_references',
          persona,
          message: `${persona}: a Geography run settled no_support_yet after encounter ${String(after.encounter)} although ${String(before.references)} coverage references existed.`,
          detail: { encounter: after.encounter, outcome, references: before.references },
        });
      else if (!SETTLED_WITHOUT_SUPPORT_CLAIM.includes(outcome) && before.trustedSupports > 0)
        violations.push({
          invariant: 'I2',
          code: 'insufficient_with_supports',
          persona,
          message: `${persona}: a Geography run settled insufficient/${outcome} after encounter ${String(after.encounter)} although ${String(before.trustedSupports)} trusted supports existed.`,
          detail: { encounter: after.encounter, outcome, trustedSupports: before.trustedSupports },
        });
    }
  }
  return violations;
}

// --- I3 -----------------------------------------------------------------------------------------------------------

function workCompletes(result: PersonaResult, results: readonly PersonaResult[]): Violation[] {
  const { run, db } = result;
  const persona = run.spec.id;
  const violations: Violation[] = [];
  // A handler that threw is a failure even when pg-boss retried the job and the retry succeeded.
  for (const [queue, count] of Object.entries(run.drains.failures))
    violations.push({
      invariant: 'I3',
      code: 'job_handler_failed',
      persona,
      message: `${persona}: a ${queue} handler threw ${String(count)} time(s) while the lab drained (${run.drains.errors[queue]?.join('; ') ?? 'no message'}).`,
      detail: { queue, count, messages: run.drains.errors[queue] ?? [] },
    });
  for (const [kind, runs] of [
    ['planner', db.plannerRuns],
    ['geography', db.geographyRuns],
  ] as const)
    for (const held of runs.filter((entry) => entry.status === 'queued' || entry.status === 'prepared'))
      violations.push({
        invariant: 'I3',
        code: 'run_held_queued',
        persona,
        message: `${persona}: ${String(held.n)} ${kind} run(s) still ${held.status} after the worker drained.`,
        // The drain is global, so the throw that held this run may have been recorded by another persona's drain.
        detail: { kind, status: held.status, count: held.n, messages: thrownBy(results, `${kind}.run`) },
      });
  if (run.drains.exhausted)
    violations.push({
      invariant: 'I3',
      code: 'drain_did_not_settle',
      persona,
      message: `${persona}: a drain reached its round limit with work still arriving.`,
      detail: {},
    });
  return violations;
}

/**
 * What the handlers of a queue threw, whichever persona's drain ran them (a drain is global): pg-boss keeps only an error
 * class, so the lab keeps the messages.
 */
export function thrownBy(results: readonly PersonaResult[], queue: string): string[] {
  return [...new Set(results.flatMap((result) => result.run.drains.errors[queue] ?? []))];
}

/**
 * The checks of the world as a whole, once every persona has finished: no job anywhere is left unfinished, whatever its
 * payload looks like or whose it is, and none was dead-lettered. They belong to no one persona, so they carry `world`.
 */
export async function evaluateWorld(world: SimWorld, results: readonly PersonaResult[]): Promise<Violation[]> {
  const thrown = (queue: string) =>
    thrownBy(results, queue.endsWith('.dead') ? queue.slice(0, -'.dead'.length) : queue);
  return (await unsettledJobs(world.geo.database.db)).map((job) => ({
    invariant: 'I3' as const,
    code: job.queue.endsWith('.dead')
      ? 'job_dead_lettered'
      : job.state === 'failed'
        ? 'job_failed'
        : 'job_not_completed',
    persona: 'world',
    message: `${String(job.n)} ${job.queue} job(s) ${job.state}${job.errorClass ? ` (${job.errorClass})` : ''} when the lab finished${thrown(job.queue).length > 0 ? `: ${thrown(job.queue).join('; ')}` : ''}.`,
    detail: {
      queue: job.queue,
      state: job.state,
      count: job.n,
      messages: thrown(job.queue),
      ...(job.errorClass ? { errorClass: job.errorClass } : {}),
    },
  }));
}

// --- I4 -----------------------------------------------------------------------------------------------------------

function onlyRealEncounters(world: SimWorld, result: PersonaResult): Violation[] {
  const { run, db } = result;
  const persona = run.spec.id;
  const violations: Violation[] = [];
  const reported = run.reportedExposures;
  for (const exposureId of db.evidenceExposures)
    if (!reported.has(exposureId))
      violations.push({
        invariant: 'I4',
        code: 'evidence_without_report',
        persona,
        message: `${persona}: evidence exists for exposure ${exposureId}, which the person never reported reading.`,
        detail: { exposureId },
      });
  for (const exposureId of db.observationExposures)
    if (!run.activatedExposures.includes(exposureId))
      violations.push({
        invariant: 'I4',
        code: 'observation_without_activation',
        persona,
        message: `${persona}: observations are stored for exposure ${exposureId}, which was never activated.`,
        detail: { exposureId },
      });
  if (db.activatedExposures !== run.activatedExposures.length)
    violations.push({
      invariant: 'I4',
      code: 'exposures_differ_from_activations',
      persona,
      message: `${persona} activated ${String(run.activatedExposures.length)} offers but the database holds ${String(db.activatedExposures)} activated exposures; an offer, a buffer or a preview must not create one.`,
      detail: { activated: run.activatedExposures.length, stored: db.activatedExposures },
    });
  // Personal Context may count a qualified unit only under a topic the person qualified a reading of.
  const qualifiedTopics = new Set(
    run.encounters
      .filter((encounter) => encounter.qualification === 'qualified')
      .map((encounter) => encounter.offer.topicId),
  );
  for (const topic of db.contextTopics)
    if (!qualifiedTopics.has(topic))
      violations.push({
        invariant: 'I4',
        code: 'context_without_qualified_reading',
        persona,
        message: `${persona}: Personal Context counts a qualified unit under ${topic}, which the person never qualified a reading of.`,
        detail: { topic },
      });
  for (const encounter of run.encounters) {
    const answered = encounter.qualification;
    if (!encounter.recorded) {
      if (answered !== undefined)
        violations.push({
          invariant: 'I4',
          code: 'evidence_while_paused',
          persona,
          message: `${persona}: encounter ${String(encounter.index)} was read while recording was paused, yet evidence exists for it.`,
          detail: { encounter: encounter.index, qualification: answered },
        });
      continue;
    }
    if (encounter.events === 0) continue;
    if (answered === undefined) {
      violations.push({
        invariant: 'I4',
        code: 'reading_not_projected',
        persona,
        message: `${persona}: encounter ${String(encounter.index)} reported ${String(encounter.events)} events but no evidence was committed for it.`,
        detail: { encounter: encounter.index },
      });
      continue;
    }
    if (answered === 'qualified' && encounter.provesFacet !== db.referencedExposures.includes(encounter.exposureId))
      violations.push({
        invariant: 'I4',
        code: 'coverage_misbound',
        persona,
        message: `${persona}: encounter ${String(encounter.index)} was a ${encounter.reading} of ${encounter.offer.unitId} (${encounter.offer.kind}) that ${encounter.provesFacet ? 'met' : 'did not meet'} what its facet needs, and Personal Context ${encounter.provesFacet ? 'holds no' : 'holds a'} coverage reference for it.`,
        detail: { encounter: encounter.index, reading: encounter.reading, provesFacet: encounter.provesFacet },
      });
    if (encounter.expectQualified !== (answered === 'qualified'))
      violations.push({
        invariant: 'I4',
        code: 'reading_misqualified',
        persona,
        message: `${persona}: encounter ${String(encounter.index)} was a ${encounter.reading} of ${encounter.offer.unitId} (${encounter.offer.kind}) that should ${encounter.expectQualified ? '' : 'not '}qualify, and the evidence rules said ${answered}.`,
        detail: {
          encounter: encounter.index,
          reading: encounter.reading,
          expected: encounter.expectQualified,
          answered,
        },
      });
  }
  for (const breach of result.isolationBreaches)
    violations.push({
      invariant: 'I4',
      code: 'foreign_activity_changed_rows',
      persona,
      message: `${persona}: a step of ${breach.actor} changed ${persona}'s rows in ${breach.tables.join(', ')}.`,
      detail: { actor: breach.actor, tables: breach.tables },
    });
  return violations;
}

// --- I5 -----------------------------------------------------------------------------------------------------------

function boundedCost(world: SimWorld, result: PersonaResult): Violation[] {
  const { run, db } = result;
  const { bounds } = world.config;
  const persona = run.spec.id;
  // Every move the person makes asks the Composer, and every activation prepares a buffer: two decisions at most per move.
  // Reading and a Like or a Save each change the person's activity and wake Geography and the Planner; the lab's drains
  // do not wait out the 30 second pacing that would coalesce them.
  const moves = run.moves.length;
  const activityChanges = run.encounters.length + run.likes.length;
  const violations: Violation[] = [];
  const check = (what: string, count: number, perUnit: number, unit: string, units: number, code: string) => {
    // One run may be in flight before the first encounter ends, so the bound allows one extra.
    if (count > perUnit * units + 1)
      violations.push({
        invariant: 'I5',
        code,
        persona,
        message: `${persona}: ${String(count)} ${what} for ${String(units)} ${unit}s exceeds ${String(perUnit)} per ${unit}.`,
        detail: { count, units, unit, bound: perUnit },
      });
  };
  check('Composer decisions', db.decisions, bounds.decisionsPerMove, 'move', moves, 'decisions_unbounded');
  check(
    'Geography runs',
    db.geographyRuns.reduce((sum, row) => sum + row.n, 0),
    bounds.geographyRunsPerActivityChange,
    'activity change',
    activityChanges,
    'geography_runs_unbounded',
  );
  check(
    'Planner runs',
    db.plannerRuns.reduce((sum, row) => sum + row.n, 0),
    bounds.plannerRunsPerActivityChange,
    'activity change',
    activityChanges,
    'planner_runs_unbounded',
  );
  return violations;
}

// --- I6 -----------------------------------------------------------------------------------------------------------

/**
 * A person's superclusters and clusters, judged over the formation points the lab took after each drain (D-446). Grouping is set
 * once, in the transaction that settles the run that formed the star, so a settled drain leaves no star ungrouped and nothing
 * already grouped may move. A group's name is replaced only when the group gains a star.
 */
export function groupViolations(persona: string, points: readonly FormationPoint[]): Violation[] {
  const violations: Violation[] = [];
  for (const [index, after] of points.entries()) {
    const grouped = after.groups.stars.length;
    if (grouped !== after.systems)
      violations.push({
        invariant: 'I6',
        code: 'star_not_grouped',
        persona,
        message: `${persona}: after encounter ${String(after.encounter)} the person has ${String(after.systems)} system(s) and ${String(grouped)} grouped star(s), once the drain had settled.`,
        detail: { encounter: after.encounter, systems: after.systems, grouped },
      });
    for (const leak of after.groups.visitLeaks)
      violations.push({
        invariant: 'I6',
        code: 'groups_in_visit',
        persona,
        message: `${persona}: after encounter ${String(after.encounter)} the stored visit copy (${leak.table}) holds a group's ${leak.kind}.`,
        detail: { encounter: after.encounter, kind: leak.kind, table: leak.table },
      });
    if (index === 0) continue;
    const before = points[index - 1]!;
    const clusterBefore = new Map(before.groups.stars.map((star) => [star.systemId, star.clusterId]));
    for (const star of after.groups.stars) {
      const was = clusterBefore.get(star.systemId);
      if (was === undefined || was === star.clusterId) continue;
      violations.push({
        invariant: 'I6',
        code: 'star_moved',
        persona,
        message: `${persona}: after encounter ${String(after.encounter)} star ${star.systemId} is in cluster ${star.clusterId}, it was in ${was} after encounter ${String(before.encounter)}.`,
        detail: { encounter: after.encounter, systemId: star.systemId, from: was, to: star.clusterId },
      });
    }
    const groupBefore = new Map<string, GroupView>(before.groups.groups.map((group) => [group.id, group]));
    for (const group of after.groups.groups) {
      const was = groupBefore.get(group.id);
      if (was === undefined) continue;
      if (group.level === 'cluster' && was.superclusterId !== group.superclusterId)
        violations.push({
          invariant: 'I6',
          code: 'cluster_moved',
          persona,
          message: `${persona}: after encounter ${String(after.encounter)} cluster ${group.id} is in supercluster ${String(group.superclusterId)}, it was in ${String(was.superclusterId)} after encounter ${String(before.encounter)}.`,
          detail: {
            encounter: after.encounter,
            clusterId: group.id,
            from: was.superclusterId,
            to: group.superclusterId,
          },
        });
      if (group.name !== was.name && group.stars <= was.stars)
        violations.push({
          invariant: 'I6',
          code: 'renamed_without_gain',
          persona,
          message: `${persona}: after encounter ${String(after.encounter)} ${group.level} ${group.id} was renamed from "${was.name}" to "${group.name}" although it holds ${String(group.stars)} star(s), not more than the ${String(was.stars)} it held after encounter ${String(before.encounter)}.`,
          detail: {
            encounter: after.encounter,
            groupId: group.id,
            level: group.level,
            from: was.name,
            to: group.name,
            starsBefore: was.stars,
            starsAfter: group.stars,
          },
        });
    }
  }
  return violations;
}
