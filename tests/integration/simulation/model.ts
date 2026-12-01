import type { ReadingKind } from './reading.js';

export type Format = 'reel' | 'scroll';

/** One offer the system chose, resolved to the fixture library. */
export interface OfferView {
  readonly offerId: string;
  readonly assetId: string;
  readonly assetRevision: number;
  readonly unitId: string;
  readonly kind: Format;
  readonly topicId: string;
  readonly systemId: string;
  /** True when the person had already met this explanation (in either format) when it was offered. */
  readonly alreadyMet: boolean;
}

/** `open` is a link the person follows (a shared link or a saved item): a move they asked for, not one the system chose. */
export type MoveKind = 'discover' | 'vertical' | 'region' | 'open';
// `region` is also recorded for a move made inside a region the person opened: the Composer offers what the region holds.

/** One navigation the person made and what the system answered. */
export interface MoveRecord {
  readonly index: number;
  readonly move: MoveKind;
  /** The format the person named (a vertical move keeps the format the person is in). */
  readonly asked?: Format;
  readonly status: 'ready' | 'pending' | 'exhausted' | 'refused';
  readonly reason?: string;
  readonly decisionId?: string;
  /** The offer the person was shown first, then the buffered ones. */
  readonly offers: readonly OfferView[];
  /** The explanations the person had met when this move was made. */
  readonly metBefore: readonly string[];
  /** Explanations of the library the person had not met when this move was made. */
  readonly unseenBefore: number;
  /** Unseen explanations that no slot of this answer offered. */
  readonly unseenLeftOut: number;
  readonly millis: number;
}

export interface EncounterRecord {
  readonly index: number;
  readonly exposureId: string;
  readonly offer: OfferView;
  readonly move: MoveKind;
  readonly reading: ReadingKind;
  /** What the evidence rules should conclude for this reading. */
  readonly expectQualified: boolean;
  /**
   * Whether the reading met what the unit's facet needs (a Scroll read through, a Reel watched to its end) while recording
   * was on: the unit then counts toward a system and a planet, and Personal Context must hold a coverage reference for it.
   */
  readonly provesFacet: boolean;
  /** Whether recording was on, so the encounter belongs to the person's history. */
  readonly recorded: boolean;
  readonly events: number;
  /** The projection's own answer, read back after the drain. */
  qualification?: 'qualified' | 'not_qualified' | 'unknown';
}

/** One group of a person's stars (a cluster or a supercluster) as the lab read it after a drain. */
export interface GroupView {
  readonly id: string;
  readonly level: 'cluster' | 'supercluster';
  /** A cluster's supercluster; absent for a supercluster. */
  readonly superclusterId?: string;
  readonly name: string;
  /** The stars the group holds: a cluster's members, or all the members of a supercluster's clusters. */
  readonly stars: number;
}

/** What the lab read of a person's superclusters and clusters after one drain, to check I6. */
export interface GroupsSnapshot {
  /** Each grouped star (the Geography id of its system) and the cluster that holds it. */
  readonly stars: readonly { readonly systemId: string; readonly clusterId: string }[];
  readonly groups: readonly GroupView[];
  /**
   * Places where the person's stored visit copy (`social.visit_systems`, `social.visit_planets`) holds a group's name or id.
   * Empty when the person has published nothing, which no persona of the lab does today.
   */
  readonly visitLeaks: readonly { readonly kind: 'name' | 'id'; readonly value: string; readonly table: string }[];
}

export const NO_GROUPS: GroupsSnapshot = { stars: [], groups: [], visitLeaks: [] };

/** What the lab saw of Geography after one drain, to date the first system and planet and check I2 and I6. */
export interface FormationPoint {
  readonly encounter: number;
  readonly systems: number;
  readonly planets: number;
  readonly regions: number;
  /** Distinct trusted coverage supports Personal Context held after the drain. */
  readonly trustedSupports: number;
  /** Raw coverage references Personal Context held after the drain (one per qualified reading of a mapped facet). */
  readonly references: number;
  /** Geography runs that settled `insufficient`, by outcome, in total, after the drain. */
  readonly insufficientOutcomes: Readonly<Record<string, number>>;
  /** The person's groups after the drain. */
  readonly groups: GroupsSnapshot;
}
