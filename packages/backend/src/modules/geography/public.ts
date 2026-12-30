/** Established personal meaning and versioned public effects, independent of scenes/renderers. */
export { GEOGRAPHY_POLICY, FORMATION } from './domain/policy.js';
export type {
  MaterialGeographyChange,
  RequestCartography,
  RequestCartographyResult,
  RunCartographer,
  ReadOwnGeography,
  ReadOwnDeltas,
  ReadOwnEmerging,
  ReadOwnPlaceConcepts,
  ReadOwnPlaceGroups,
  ReadOwnFacetScrolls,
  PublishGeographyDelta,
} from './application/ports.js';
export { CartographyJobSchema, type CartographyJob, cartographyQueue, publishDeltaQueue } from './events.js';
export type { SettleQuiet, SettleQuietResult, SettleQuietOutcome, SweepQuiet } from './application/quiet.js';
export {
  SettleQuietJobSchema,
  type SettleQuietJob,
  buildWaitingMapsQueue,
  settleQuietQueue,
  sweepQuietQueue,
} from './events.js';
export type { MayBuildMap } from './application/ports.js';
export type { BuildWaitingMaps } from './application/waiting-maps.js';
export type { BackfillGroups } from './application/backfill-groups.js';
export { BackfillGroupsJobSchema, type BackfillGroupsJob, backfillGroupsQueue } from './events.js';
export const GEOGRAPHY_MATERIAL_CHANGE = Symbol('geography.materialChange');
export const REQUEST_CARTOGRAPHY = Symbol('geography.requestCartography');
export const RUN_CARTOGRAPHER = Symbol('geography.runCartographer');
export const READ_OWN_GEOGRAPHY = Symbol('geography.readOwn');
export const READ_OWN_DELTAS = Symbol('geography.readDeltas');
export const READ_OWN_EMERGING = Symbol('geography.readEmerging');
export const READ_OWN_PLACE_CONCEPTS = Symbol('geography.readPlaceConcepts');
export const READ_OWN_PLACE_GROUPS = Symbol('geography.readPlaceGroups');
export const READ_OWN_FACET_SCROLLS = Symbol('geography.readFacetScrolls');
export const PUBLISH_GEOGRAPHY_DELTA = Symbol('geography.publishDelta');
export const SETTLE_QUIET = Symbol('geography.settleQuiet');
export const SWEEP_QUIET = Symbol('geography.sweepQuiet');
/** `MaterialGeographyChange` that does nothing for a person without the Universe. */
export const MATERIAL_CHANGE_WITH_UNIVERSE = Symbol('geography.materialChangeWithUniverse');
/** `MayBuildMap`. */
export const MAY_BUILD_MAP = Symbol('geography.mayBuildMap');
export const BUILD_WAITING_MAPS = Symbol('geography.buildWaitingMaps');
export const BACKFILL_GROUPS = Symbol('geography.backfillGroups');

export type {
  GeographySceneInput,
  ReadGeographySceneInput,
  SceneInputSelection,
  ReadGeographyChangedSystems,
  GeographyApplied,
} from './application/ports.js';
export const READ_GEOGRAPHY_SCENE_INPUT = Symbol('geography.readSceneInput');
export const READ_GEOGRAPHY_CHANGED_SYSTEMS = Symbol('geography.readChangedSystems');
export const GEOGRAPHY_APPLIED = Symbol('geography.applied');
export type { GeographyRegionConstraint, ReadOwnRegionConstraint } from './application/ports.js';
export const READ_OWN_REGION_CONSTRAINT = Symbol('geography.readOwnRegionConstraint');
export type { ReadOwnSystemTopic } from './application/ports.js';
export const READ_OWN_SYSTEM_TOPIC = Symbol('geography.readOwnSystemTopic');
export type { ReadOwnGalaxies, OwnGalaxy } from './application/ports.js';
export const READ_OWN_GALAXIES = Symbol('geography.readOwnGalaxies');
export { GeographyRegionConstraintSchema } from './application/region-constraint.js';

export { CHECK_GEOGRAPHY_RECORDING_RUN } from '../../reasoning/public.js';
