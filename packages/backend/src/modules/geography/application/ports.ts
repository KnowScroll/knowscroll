import type {
  GeographyRevisions,
  GeographyAlias,
  GeographyObject,
  GeographyRoute,
  UniverseDelta,
  ReadGeography,
  GeographySnapshot,
  ReadUniverseDeltas,
  UniverseDeltas,
  EmergingUniverse,
  ReadEmergingUniverse,
  PlaceConcepts,
  ReadPlaceConcepts,
  PlaceGroups,
  PlaceGroupsV2,
  ReadPlaceGroups,
  FacetScrolls,
  ReadFacetScrolls,
} from '@knowscroll/contracts';
import type { SystemPlanets } from '../domain/galaxy.js';
import type { GroupNaming } from '../domain/groups.js';
import type {
  WithPersonalScope,
  PersonalScopeTx,
  PersonalAuthority,
  CheckPersonalOwnerActive,
  FenceOwnAccount,
  FencePersonalRecording,
  RecordingScopeTx,
} from '../../identity/public.js';
import type {
  ClearCoverageDirty,
  MarkCoverageDirty,
  ReadCoverageDirty,
  ReadCoverageInputs,
  ReadTopicUnits,
  ReadFacetFirstReads,
  ReadTrustedCoverage,
  TrustedCoverageQuery,
  TrustedCoverageRead,
} from '../../personal-context/public.js';
import type { RecordingReasoningHarness } from '../../../reasoning/public.js';
import type { Catalogue as CatalogueSource, ReadReleasedFacetScrolls } from '../../content/public.js';
import type { Mac } from '../domain/ids.js';
import type { PlaceSchedule } from '../domain/quiet.js';
import type { GeographyProposal, FormationFacts, Place, Route } from '../domain/policy.js';
import type { CartographyJob, PublishDeltaJob } from '../events.js';
import type { RegionEncounterTarget } from '@knowscroll/contracts';
/** Current established own hierarchy only; no Scene label, evidence or renderer authority. */
export interface GeographyRegionConstraint {
  readonly version: 'geography-region-constraint.v1';
  readonly target: RegionEncounterTarget;
  readonly planetId: string;
  readonly planetObjectRevision: number;
  readonly systemId: string;
  readonly topicId: string;
  readonly facetId: string;
  readonly truthStatus: 'factual';
  readonly catalogueVersion: 'content-concepts.v1';
}
export type ReadOwnRegionConstraint = (
  scope: PersonalScopeTx,
  target: RegionEncounterTarget,
) => Promise<
  | { readonly kind: 'read'; readonly constraint: GeographyRegionConstraint }
  | {
      readonly kind: 'unavailable';
      readonly reason: 'stale_target' | 'unsupported_region' | 'temporarily_unavailable';
      readonly geographyRevision: number;
    }
  | { readonly kind: 'refused' }
>;
/** One of the caller's own established factual systems and its catalogue topic (#697); `topicId` is a library system id. */
export type ReadOwnSystemTopic = (
  scope: PersonalScopeTx,
  systemId: string,
) => Promise<
  | { readonly kind: 'read'; readonly systemId: string; readonly topicId: string }
  | { readonly kind: 'unavailable'; readonly reason: 'not_on_map' | 'temporarily_unavailable' }
  | { readonly kind: 'refused' }
>;
/** One of the caller's own galaxies (#975, D-492): the subject's system on the map and when it became a galaxy. */
export interface OwnGalaxy {
  readonly systemId: string;
  readonly formedAt: string;
}
/** The caller's own galaxies in the order they formed, read inside the scope the caller already holds (#982, D-493). */
export type ReadOwnGalaxies = (
  scope: PersonalScopeTx,
) => Promise<{ readonly kind: 'read'; readonly galaxies: readonly OwnGalaxy[] } | { readonly kind: 'refused' }>;
export interface RegionConstraintPorts {
  readonly catalogue: CatalogueSource;
  readonly ownerActive: CheckPersonalOwnerActive;
  readonly state: GeographyStore['state'];
  /** One indexed own/epoch lookup per call, never the whole Geography view. */
  readonly object: (
    scope: PersonalScopeTx,
    selector: { readonly id: string } | { readonly key: string },
  ) => Promise<unknown>;
}
export type GeographySource = {
  readonly generation: number;
} & (
  | { readonly kind: 'material'; readonly sourceRevision: number }
  | { readonly kind: 'command'; readonly commandId: string }
  | { readonly kind: 'legacy1' }
);
export interface GeographyState extends GeographyRevisions {
  readonly desiredSource?: GeographySource;
  readonly desiredRevision: number;
  readonly materialRevision: number;
  readonly publishedRevision: number;
  readonly activeRunId?: string;
  /** The earliest the next run may start (`pacing.ts`); absent means no wait. */
  readonly nextRunNotBefore?: string;
}
export interface GeographyView {
  readonly state: GeographyState;
  readonly objects: readonly Place[];
  readonly routes: readonly Route[];
  readonly aliases: readonly GeographyAlias[];
}
/** The stored places cut down to what they are and which concept they stand for, with the map's revisions. */
export interface GeographyOutline {
  readonly state: GeographyState;
  readonly places: readonly Pick<Place, 'id' | 'kind' | 'truthStatus' | 'conceptId'>[];
}
/**
 * What an incremental evaluation read (D-416): the topics whose supports its facts hold, the personal scope revision it
 * read the dirty set at (a dirty row at or below it was seen), and whether more topics were dirty than one run takes.
 */
export interface EvaluationScope {
  /** The topics evaluated in full (the newest keys of each facet): the dirty rows of these are cleared when the run settles. */
  readonly topics: readonly string[];
  /** Other topics of the same systems read beside them, one key of each facet: read, never cleared, so a neighbour that was dirty still is. */
  readonly neighbours?: readonly string[];
  readonly dirtyThrough: number;
  readonly hasMore: boolean;
  /**
   * The systems whose other supported topics were read beside the touched ones. Their last support is taken from what was
   * read, never from what an earlier evaluation stored, and a re-read of the same topics must do the same.
   */
  readonly systemsRead?: readonly string[];
  /**
   * The evaluated topics that have support keys none of which is trusted now (content withdrawn, a map corrected, a read that
   * observed nothing). Their dirty rows are kept in backoff, not cleared, so they are judged again when the content is trusted.
   */
  readonly untrusted?: readonly string[];
  /** Nothing trusted was found in the evaluated topics but the reader's other recent topics hold trusted support: healthy. */
  readonly otherTrusted?: true;
}
export interface GeographyContext {
  readonly version: 'cartographer-context.v1';
  /**
   * The catalogue release this context was frozen against (D-419). The re-check at apply reads that release, not a newer one, so
   * a topic added in between never changes a decision already made. Absent only on a context frozen before releases existed:
   * it is read against the current release, which for the seeded catalogue is the same one.
   */
  readonly catalogueRelease?: number;
  readonly transitionId: string;
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly desiredRevision: number;
  readonly pcRevision: number;
  readonly scopeRevision: number;
  readonly probes: readonly TrustedCoverageQuery['probes'][number][];
  readonly facts: FormationFacts;
  readonly factsSha256: string;
  /** The trusted read the facts come from. Its certificate bodies stay in Personal Context; the witnesses name their digests. */
  readonly coverage: TrustedCoverageRead;
  readonly base: GeographyRevisions;
  /** Absent in a context frozen before incremental evaluation, which held every topic the person had reached. */
  readonly evaluated?: EvaluationScope;
  /**
   * The groups this run asks the model to name (#871, D-446). Not part of the facts: formation never reads it, and the apply's
   * re-check compares facts alone. Absent when no star waits for a group, and in contexts frozen before grouping existed.
   */
  readonly naming?: GroupNaming;
}
/**
 * Why no frozen context could be prepared. Each is recorded as the run's outcome (`geography.runs.outcome`)
 * so a healthy new reader is told apart from a limit that needs an engineer:
 * - `no_support_yet`: the person has no coverage references yet. Healthy; nothing was read or allocated.
 * - `coverage_limit`: the trusted read cannot hold even one probe's proof.
 * - `coverage_authority_changed`: Content or Evidence moved while the proof was read; the next reading tries again.
 * - `structure_limit`: more places or routes than one universe may hold.
 * - `context_too_large`: the frozen context would pass its size bound.
 */
export type PreparationRefusal =
  'no_support_yet' | 'coverage_limit' | 'coverage_authority_changed' | 'structure_limit' | 'context_too_large';
export type GeographyPreparation =
  | {
      readonly kind: 'prepared';
      readonly context: GeographyContext;
      /** Distinct supports the catalogue and truth checks accept (the context holds them all). */
      readonly supportKeys: number;
      /** Places and relations stored, as the structure limit counts them. */
      readonly structure: StructureCounts;
    }
  | {
      readonly kind: 'unavailable';
      readonly reason: PreparationRefusal;
      /** What a run was trying to evaluate: the dirty topics it took and the revision it read them at. Absent when no dirty set was read. */
      readonly attempted?: { readonly topics: readonly string[]; readonly dirtyThrough: number };
    };
/** Places and relations a universe stores, each counted up to 1001, which is past the structure limit. */
export interface StructureCounts {
  readonly objects: number;
  readonly relations: number;
}
/** A stored place with when the newest support under it was last seen. */
export interface StoredPlace {
  readonly place: Place;
  readonly lastSupportAt: string | undefined;
}
/** One of the person's stars, as grouping reads it. The store lists them in the order they formed. */
export interface StoredSystem {
  /** The system's id on the map. */
  readonly id: string;
  readonly key: string;
  /** The system's catalogue id. */
  readonly systemId: string;
  readonly label: string;
}
/** A stored supercluster or cluster (#871). `superclusterId` is set on a cluster only. */
export interface StoredGroup {
  readonly id: string;
  readonly key: string;
  readonly level: 'cluster' | 'supercluster';
  readonly superclusterId?: string;
  readonly formedOrder: number;
  readonly name: string;
  readonly nameSource: 'model' | 'first_star';
}
/** A star's cluster, set once. */
export interface StoredMember {
  readonly systemObjectId: string;
  readonly clusterId: string;
  readonly joinedOrder: number;
}
/** A universe's groups in the order they formed and its memberships in the order they were made. */
export interface StoredGrouping {
  readonly groups: readonly StoredGroup[];
  readonly members: readonly StoredMember[];
}
/** A galaxy as stored (#975, D-492): a subject that became a galaxy for this person. Written once, never changed. */
export interface StoredGalaxy {
  /** The subject's system on the map. */
  readonly systemObjectId: string;
  readonly formedAt: string;
  /** The Geography revision of the delta whose apply wrote it. */
  readonly revision: number;
  readonly ruleVersion: string;
  readonly planetsRequired: number;
  readonly planetsAtFormation: number;
}
export interface GeographyRunHeader {
  readonly recording?: { readonly accountId: string; readonly source: GeographySource };
  readonly contextSha256?: string;
  readonly modelContextSha256?: string;
  readonly normalWakeId?: string;
  readonly claimWakeClaimId?: string;
  readonly hasContext: boolean;
  readonly id: string;
  readonly desiredRevision: number;
  readonly status: 'queued' | 'prepared' | 'blocked' | 'unknown' | 'accepted' | 'rejected' | 'stale' | 'insufficient';
  readonly claimId?: string;
  readonly claimUntil?: string;
  readonly outcome?: string;
}
export interface GeographyAccountingHeader {
  readonly claimId?: string;
  readonly claimUntil?: string;
  readonly claimWakeClaimId?: string;
  readonly normalWakeId?: string;
  readonly legacyOrigin: boolean;
  readonly id: string;
  readonly status: GeographyRunHeader['status'];
  readonly accountId?: string;
  readonly generation?: number;
}
export interface GeographyRun extends Omit<GeographyRunHeader, 'hasContext'> {
  readonly id: string;
  readonly desiredRevision: number;
  readonly status: 'queued' | 'prepared' | 'blocked' | 'unknown' | 'accepted' | 'rejected' | 'stale' | 'insufficient';
  readonly claimId?: string;
  readonly claimUntil?: string;
  readonly context?: GeographyContext;
  readonly proposal?: GeographyProposal;
  readonly attemptId?: string;
  readonly outcome?: string;
}
export interface GeographyStore {
  root(scope: RecordingScopeTx): Promise<{ readonly accountId: string; readonly revision: number }>;
  header(scope: PersonalScopeTx, id: string): Promise<GeographyRunHeader | undefined>;
  accountingHeader(scope: PersonalScopeTx, id: string): Promise<GeographyAccountingHeader | undefined>;
  context(scope: RecordingScopeTx, id: string): Promise<GeographyContext | undefined>;
  /** Ends a run nothing will resume; `outcome` says why (default: a revoked recording generation). */
  retire(scope: PersonalScopeTx, id: string, outcome?: string): Promise<void>;
  /** Settles the exact claimed run the harness refused before admitting it, and releases its claim. */
  finishUnadmitted(
    scope: PersonalScopeTx,
    id: string,
    claimId: string,
    settlement: { readonly status: 'accepted' | 'insufficient' | 'stale'; readonly outcome: string },
  ): Promise<void>;
  consumeNormalWake(scope: PersonalScopeTx, id: string, wakeId: string): Promise<boolean>;
  setNormalWake(scope: PersonalScopeTx, id: string, wakeId: string): Promise<boolean>;
  state(scope: PersonalScopeTx): Promise<GeographyState>;
  writeState(scope: PersonalScopeTx, state: GeographyState): Promise<void>;
  view(scope: PersonalScopeTx): Promise<GeographyView>;
  /** The same places as `view`, in the same order and bound, without their other fields or any route or alias. */
  outline(scope: PersonalScopeTx): Promise<GeographyOutline>;
  /** How many places and relations are stored, each up to 1001. One indexed count, never the rows. */
  structure(scope: PersonalScopeTx): Promise<StructureCounts>;
  /** The stored places with these semantic keys, by the unique (universe, epoch, key) index, with their last support. */
  places(scope: PersonalScopeTx, keys: readonly string[]): Promise<readonly StoredPlace[]>;
  /** The stored places with these ids; ids of another universe or epoch find nothing. */
  placesById(scope: PersonalScopeTx, ids: readonly string[]): Promise<readonly Place[]>;
  /** The stored routes with these semantic keys (the sorted pair of planet keys). */
  routes(scope: PersonalScopeTx, keys: readonly string[]): Promise<readonly Route[]>;
  /**
   * The universe's place secret (hex). With `create` it is made at the first call and kept until the universe is cleared
   * or erased; without it a universe that has none answers undefined and nothing is written.
   */
  placeSecret(scope: PersonalScopeTx, create: boolean): Promise<string | undefined>;
  /**
   * The universe's factual systems in the order they formed: by the revision of the delta that created each (a system with
   * none first), then by semantic key, so the systems one delta created keep the order a run predicted for them.
   */
  systems(scope: PersonalScopeTx): Promise<readonly StoredSystem[]>;
  /** Whether any of the universe's factual systems is in no cluster yet: one bounded query, before grouping reads anything else. */
  hasUngroupedStars(scope: PersonalScopeTx): Promise<boolean>;
  /** The universe's superclusters, clusters and memberships (#871). */
  grouping(scope: PersonalScopeTx): Promise<StoredGrouping>;
  /** The labels of the factual planets of these systems (by semantic key), each system's in label order. */
  planetNames(scope: PersonalScopeTx, systemKeys: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>>;
  /** Inserts new groups (superclusters before the clusters that name them), renames groups and inserts memberships. */
  saveGroups(
    scope: PersonalScopeTx,
    writes: {
      readonly formed: readonly StoredGroup[];
      readonly renamed: readonly Pick<StoredGroup, 'id' | 'name' | 'nameSource'>[];
      readonly members: readonly StoredMember[];
    },
  ): Promise<void>;
  /**
   * The universe's factual systems with the planets stored under each (#975, D-492): the whole universe, whatever the planets' topics
   * became, in semantic-key order. One query, bounded by the 1,000-place limit.
   */
  systemPlanets(scope: PersonalScopeTx): Promise<readonly SystemPlanets[]>;
  /** The universe's galaxies in the order they formed (then by system id). One query. */
  galaxies(scope: PersonalScopeTx): Promise<readonly StoredGalaxy[]>;
  /** Inserts galaxies. A galaxy is written once and a second write for a system is a conflict, so callers write only systems that have none. */
  saveGalaxies(scope: PersonalScopeTx, galaxies: readonly StoredGalaxy[]): Promise<void>;
  /** Writes when each place was last supported and when it next needs a look, by semantic key. */
  saveSchedule(scope: PersonalScopeTx, schedules: readonly PlaceSchedule[]): Promise<void>;
  /** Moves the next look of these places (by id) to `at`, for places a settle could not decide. */
  deferQuiet(scope: PersonalScopeTx, ids: readonly string[], at: Date): Promise<void>;
  /**
   * Looks at these places again later because a settle could not read them: `unreadRetryMs` after `now`, doubling with each
   * look, and not at all from the `QUIET_SWEEP.unreadAttempts`th look (their next look is cleared until reading stores it again).
   */
  backOffQuiet(scope: PersonalScopeTx, ids: readonly string[], now: Date): Promise<void>;
  /** Places due for a look at `at` (oldest first, at most `limit`): what the dry run says a settle would see. */
  duePlaces(scope: PersonalScopeTx, at: Date, limit: number): Promise<readonly Place[]>;
  /**
   * Bounded reads for a map at scale (D-417): none of them loads the whole map, and none fails because the map is
   * large. The revisions and how many places exist.
   */
  head(scope: PersonalScopeTx): Promise<{ readonly state: GeographyState; readonly objectCount: number }>;
  /**
   * Exactly these systems: each system, its star, planets and regions, the routes between their planets and the aliases
   * of those places. A system that does not exist contributes nothing.
   */
  systemView(
    scope: PersonalScopeTx,
    systemIds: readonly string[],
  ): Promise<{
    readonly objects: readonly Place[];
    readonly routes: readonly Route[];
    readonly aliases: readonly GeographyAlias[];
  }>;
  /**
   * The systems, in id order after `after`, that hold a place or route whose revision stamp is above `since`: a place
   * changed (created, relabelled, set active or quiet) or a route connected or withdrawn after that revision.
   */
  changedSystems(
    scope: PersonalScopeTx,
    since: number,
    after: string | undefined,
    limit: number,
  ): Promise<{ readonly systemIds: readonly string[]; readonly more: boolean }>;
  /** One page of every place of the universe in id order after `after`, each with its parent's id (null for a system). */
  pageObjects(
    scope: PersonalScopeTx,
    after: string | undefined,
    limit: number,
  ): Promise<readonly { readonly place: Place; readonly parentId: string | null }[]>;
  hasObject(scope: PersonalScopeTx, id: string): Promise<boolean>;
  writeRun(scope: PersonalScopeTx, run: GeographyRun): Promise<void>;
  findDelta(
    scope: PersonalScopeTx,
    transitionId: string,
  ): Promise<{ readonly hash: string; readonly delta: UniverseDelta } | undefined>;
  deltas(scope: PersonalScopeTx, after: number, limit: number): Promise<readonly UniverseDelta[]>;
  saveObject(scope: PersonalScopeTx, object: Place, supportRefs: readonly string[]): Promise<void>;
  saveRoute(scope: PersonalScopeTx, route: Route, supportRefs: readonly string[]): Promise<void>;
  /** `runId` is absent for a delta no Cartographer run made (a quiet-sweep settle). */
  writeDelta(scope: PersonalScopeTx, runId: string | undefined, hash: string, delta: UniverseDelta): Promise<void>;
}
export interface GeographyPorts {
  /** The topic catalogue (D-419): a use case reads one release of it and pins that release for the whole evaluation. */
  readonly catalogue: CatalogueSource;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  readonly ownerActive: CheckPersonalOwnerActive;
  readonly store: GeographyStore;
  readonly readDirty: ReadCoverageDirty;
  readonly clearDirty: ClearCoverageDirty;
  readonly markDirty: MarkCoverageDirty;
  readonly readInputs: ReadCoverageInputs;
  readonly readTrusted: ReadTrustedCoverage;
  readonly hash: (value: unknown) => string;
  /** HMAC-SHA-256 as hex. Derived ids are `mac(placeSecret, key)`. */
  readonly mac: Mac;
  /** A new place secret (256 random bits as hex). */
  readonly seed: () => string;
  readonly newId: () => string;
  readonly now: () => Date;
  readonly advance: (scope: PersonalScopeTx) => Promise<number>;
  /**
   * Wakes a run. Without `delayed` the wake is immediate; `startAfter` alone delays the ordinary wake;
   * with `expectedClaimId` it is the recovery wake bound to that claim.
   */
  readonly enqueue: (
    scope: RecordingScopeTx,
    runId: string,
    delayed?: { readonly startAfter: Date; readonly expectedClaimId?: string },
  ) => Promise<boolean>;
  /** Necessary metadata cleanup only: current desired source may wake a revoked older header. */
  readonly enqueueRetirement: (scope: RecordingScopeTx, runId: string) => Promise<void>;
  readonly applied: GeographyApplied;
  readonly rootRevision: (scope: PersonalScopeTx) => Promise<number>;
  readonly enqueueDelta: (scope: PersonalScopeTx, delta: UniverseDelta) => Promise<void>;
  readonly notify: (scope: PersonalScopeTx, revision: number, eventId: string) => Promise<void>;
  readonly receipts: {
    find(
      scope: PersonalScopeTx,
      commandId: string,
      input: unknown,
    ): Promise<
      { readonly kind: 'new' | 'refused' } | { readonly kind: 'replay'; readonly outcome: RequestCartographyResult }
    >;
    insert(scope: PersonalScopeTx, commandId: string, input: unknown): Promise<void>;
    complete(scope: PersonalScopeTx, commandId: string, outcome: RequestCartographyResult): Promise<void>;
  };
}
export interface CartographerPorts extends GeographyPorts {
  readonly harness: RecordingReasoningHarness;
  /** The `KS_CARTOGRAPHER_ENABLED` switch. Spend stays bounded by the shared reasoning budgets. */
  readonly enabled: () => boolean;
  /** Asked when a run starts, before its model call, and when it ends, before the next one. For a person without the Universe the work waits. */
  readonly mayBuild: MayBuildMap;
}
/** Port: whether this person has the Universe (feature control, D-522), so that a map is built for them. */
export type MayBuildMap = (scope: PersonalScopeTx) => Promise<boolean>;
export type MaterialGeographyChange = (
  scope: RecordingScopeTx,
  input: { readonly sourceRevision: number; readonly recordingGeneration: number },
) => Promise<void>;
export type RequestCartographyResult =
  | {
      readonly kind: 'accepted';
      readonly runId: string;
      readonly desiredRevision: number;
      readonly privacyEpoch: number;
      readonly revision: number;
    }
  | {
      readonly kind: 'refused';
      readonly reason: 'scope_refused' | 'command_key_reused' | 'run_not_resumable' | 'recording_required';
    };
export type RequestCartography = (
  authority: PersonalAuthority,
  command: { readonly commandId: string; readonly resumeRunId?: string; readonly recordingGeneration?: number },
) => Promise<RequestCartographyResult>;
export type RunCartographer = (job: CartographyJob, signal: AbortSignal) => Promise<void>;
export type PublishGeographyDelta = (job: PublishDeltaJob) => Promise<void>;
export type ReadOwnGeography = (
  authority: PersonalAuthority,
  query: ReadGeography,
) => Promise<
  | { readonly kind: 'read'; readonly snapshot: GeographySnapshot }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' | 'selection_not_found' }
>;
export type ReadOwnDeltas = (
  authority: PersonalAuthority,
  query: ReadUniverseDeltas,
) => Promise<
  | { readonly kind: 'read'; readonly deltas: UniverseDeltas }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' }
>;

/** Dust cues read the same scope and store as the other own reads, plus Personal Context's snapshot. */
export interface EmergingPorts extends Pick<
  GeographyPorts,
  'catalogue' | 'withScope' | 'ownerActive' | 'store' | 'hash' | 'now'
> {
  readonly readTopicUnits: ReadTopicUnits;
}
export type ReadOwnPlaceConcepts = (
  authority: PersonalAuthority,
  query: ReadPlaceConcepts,
) => Promise<
  | { readonly kind: 'read'; readonly concepts: PlaceConcepts }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' }
>;
/**
 * Own superclusters and clusters (#871, D-446), and with `version: 'universe-place-groups.v2'` the person's galaxies (#975, D-492):
 * the answer is the version asked for. Read-only: it never wakes a run, calls a model or writes.
 */
export type ReadOwnPlaceGroups = (
  authority: PersonalAuthority,
  query: ReadPlaceGroups,
) => Promise<
  | { readonly kind: 'read'; readonly groups: PlaceGroups | PlaceGroupsV2 }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' }
>;
/**
 * The Scrolls the person read under one of their own regions' facet (#977, D-491). Read-only: it never wakes a run, calls a model or
 * writes. A region id that is not the caller's own factual region, or whose planet or facet the catalogue no longer holds, is
 * `region_not_found`, whether it is another person's, a place of another kind, or unknown.
 */
export type ReadOwnFacetScrolls = (
  authority: PersonalAuthority,
  query: ReadFacetScrolls,
) => Promise<
  | { readonly kind: 'read'; readonly facetScrolls: FacetScrolls }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' | 'region_not_found' }
>;
/** What the facet read uses: the person's own geography, the trusted reading proof, and the released library. */
export interface FacetScrollsPorts extends Pick<
  GeographyPorts,
  'catalogue' | 'withScope' | 'ownerActive' | 'store' | 'readTrusted'
> {
  /** The units read under one facet, in the order first read. */
  readonly readFirstReads: ReadFacetFirstReads;
  /** The released Scrolls of a facet, split by the units read. */
  readonly readFacetScrolls: ReadReleasedFacetScrolls;
}
export type ReadOwnEmerging = (
  authority: PersonalAuthority,
  query: ReadEmergingUniverse,
) => Promise<
  | { readonly kind: 'read'; readonly emerging: EmergingUniverse }
  | { readonly kind: 'refused'; readonly reason: 'scope_refused' }
>;

/** Minimized canonical Geography projection input; never evidence, prompts or support refs. */
export interface GeographySceneInput {
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly personalRevision: number;
  readonly geography: GeographyRevisions;
  /** How many established places the universe holds, whether or not `objects` lists them. */
  readonly objectCount: number;
  readonly objects: readonly (GeographyObject & { readonly meaningId: string })[];
  readonly routes: readonly GeographyRoute[];
  readonly aliases: readonly GeographyAlias[];
}
/**
 * What a scene input read lists (D-417). Omitted: every place of the universe, for readers that hold the whole map
 * (it refuses with `limit` past 1000 places or relations). `head` lists none and answers from the revisions. `systems`
 * lists exactly those systems with the routes between their planets, however large the rest of the map is. Aliases are
 * only listed by a whole read.
 */
export type SceneInputSelection =
  { readonly kind: 'head' } | { readonly kind: 'systems'; readonly systemIds: readonly string[] };
export type ReadGeographySceneInput = (
  scope: PersonalScopeTx,
  selection?: SceneInputSelection,
) => Promise<
  | { readonly kind: 'read'; readonly input: GeographySceneInput }
  | {
      readonly kind: 'unavailable';
      readonly reason: 'limit' | 'temporarily_unavailable';
      readonly geography: GeographyRevisions;
      readonly personalRevision: number;
    }
  | { readonly kind: 'refused' }
>;
/**
 * The systems a scene projection has to look at again: those with a place whose revision is above `since`, in id order
 * after `after`, at most `limit` of them. Read from the places' own revision stamps, so it holds for a map no delta
 * was ever written for.
 */
export type ReadGeographyChangedSystems = (
  scope: PersonalScopeTx,
  query: { readonly since: number; readonly after?: string; readonly limit: number },
) => Promise<{ readonly systemIds: readonly string[]; readonly more: boolean }>;
export type GeographyApplied = (
  scope: RecordingScopeTx,
  input: {
    readonly transitionId: string;
    readonly recordingGeneration: number;
    readonly geography: GeographyRevisions;
    readonly personalRevision: number;
    /** Actual creation operations from the just-committed delta, not model proposals or Scene
     * inference. Optional only for old fixture/composition callers; apply always supplies it. */
    readonly committedCreations?: {
      readonly recordedAt: string;
      readonly targets: readonly {
        readonly operation: 'create_system' | 'establish_star' | 'form_planet' | 'add_region';
        readonly objectId: string;
        readonly parentId: string;
        readonly kind: 'system' | 'star' | 'planet' | 'region';
        readonly objectRevision: number;
        readonly label: string;
        readonly truthStatus: 'factual' | 'hypothetical';
      }[];
    };
  },
) => Promise<void>;
