import { READ_OWN_STANDING, type ReadOwnStanding } from '../../access/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import {
  FIND_OPENABLE_ASSET,
  LOCK_CURRENT_ENCOUNTERS,
  LOCK_REGION_ENCOUNTER_CANDIDATES,
  READ_DISCOVERY_CANDIDATES,
  READ_EXACT_ENCOUNTER,
  READ_LIBRARY_REELS,
  READ_OFFER_ENCOUNTER,
  READ_REEL_FOR_SCROLL,
  READ_REGION_ENCOUNTER_CANDIDATES,
  type FindOpenableAsset,
  type LockCurrentEncounters,
  type LockRegionEncounterCandidates,
  type ReadDiscoveryCandidates,
  type ReadExactEncounter,
  type ReadLibraryReels,
  type ReadOfferEncounter,
  type ReadReelForScroll,
  type ReadRegionEncounterCandidates,
} from '../public.js';
import { withoutReels } from '../application/without-reels.js';
import { lockCurrentEncounters } from './current-encounters.js';
import { readDiscoveryCandidates, readExactEncounter, readOfferEncounter } from './discovery-store.js';
import { readLibraryReels } from './library-reels.js';
import { findOpenableAsset } from './postgres-store.js';
import { readReelForScroll } from './reel-for-scroll.js';
import { lockRegionEncounterCandidates, readRegionEncounterCandidates } from './region-candidates.js';

/** The reads through which one person gets a Reel: the feed, a region, a request, Watch together, "Make it a Reel", opening one by address. */
export interface ReelReads {
  readonly readDiscoveryCandidates: ReadDiscoveryCandidates;
  readonly readExactEncounter: ReadExactEncounter;
  readonly readOfferEncounter: ReadOfferEncounter;
  readonly readRegionCandidates: ReadRegionEncounterCandidates;
  readonly lockRegionCandidates: LockRegionEncounterCandidates;
  readonly lockCurrentEncounters: LockCurrentEncounters;
  readonly readLibraryReels: ReadLibraryReels;
  readonly readReelForScroll: ReadReelForScroll;
  readonly findOpenableAsset: FindOpenableAsset;
}

/**
 * The same reads for a person who may not have Reels (feature control, D-522). Without the feature a client counts as one that cannot
 * draw a Reel, whatever it declared, now or when its session or exposure was stored. The stored capabilities stay as they were, so a
 * session has its Reels again as soon as the person has.
 */
export function gateReels(reads: ReelReads, readOwnStanding: ReadOwnStanding): ReelReads {
  const hasReels = async (scope: PersonalScopeTx) => (await readOwnStanding(scope)).features.reels === 'on';
  const asAllowed =
    <Query extends { readonly capabilities: unknown }, Answer>(
      read: (scope: PersonalScopeTx, query: Query) => Promise<Answer>,
    ) =>
    async (scope: PersonalScopeTx, query: Query): Promise<Answer> =>
      read(scope, (await hasReels(scope)) ? query : { ...query, capabilities: withoutReels(query.capabilities) });
  return {
    async readDiscoveryCandidates(scope, query) {
      if (await hasReels(scope)) return reads.readDiscoveryCandidates(scope, query);
      const formats = query.formats.filter((format) => format !== 'reel');
      return formats.length === 0 ? [] : reads.readDiscoveryCandidates(scope, { ...query, formats });
    },
    readExactEncounter: asAllowed(reads.readExactEncounter),
    readOfferEncounter: asAllowed(reads.readOfferEncounter),
    readRegionCandidates: asAllowed(reads.readRegionCandidates),
    lockRegionCandidates: asAllowed(reads.lockRegionCandidates),
    lockCurrentEncounters: asAllowed(reads.lockCurrentEncounters),
    readLibraryReels: async (scope, ...query) =>
      (await hasReels(scope)) ? reads.readLibraryReels(scope, ...query) : [],
    readReelForScroll: async (scope, ...scroll) =>
      (await hasReels(scope))
        ? reads.readReelForScroll(scope, ...scroll)
        : { recipeKey: null, releasedReel: null, reason: 'not_served' },
    async findOpenableAsset(scope, assetId) {
      const asset = await reads.findOpenableAsset(scope, assetId);
      return asset?.kind === 'reel' && !(await hasReels(scope)) ? undefined : asset;
    },
  };
}

const ungated: ReelReads = {
  readDiscoveryCandidates,
  readExactEncounter,
  readOfferEncounter,
  readRegionCandidates: readRegionEncounterCandidates,
  lockRegionCandidates: lockRegionEncounterCandidates,
  lockCurrentEncounters,
  readLibraryReels,
  readReelForScroll,
  findOpenableAsset,
};

const TOKENS = {
  readDiscoveryCandidates: READ_DISCOVERY_CANDIDATES,
  readExactEncounter: READ_EXACT_ENCOUNTER,
  readOfferEncounter: READ_OFFER_ENCOUNTER,
  readRegionCandidates: READ_REGION_ENCOUNTER_CANDIDATES,
  lockRegionCandidates: LOCK_REGION_ENCOUNTER_CANDIDATES,
  lockCurrentEncounters: LOCK_CURRENT_ENCOUNTERS,
  readLibraryReels: READ_LIBRARY_REELS,
  readReelForScroll: READ_REEL_FOR_SCROLL,
  findOpenableAsset: FIND_OPENABLE_ASSET,
} as const satisfies Record<keyof ReelReads, symbol>;

/** The only providers of these nine reads: there is no binding of them without the gate, so their place in a list does not matter. */
export function gatedReelProviders() {
  return (Object.keys(TOKENS) as (keyof ReelReads)[]).map((read) => ({
    provide: TOKENS[read],
    inject: [READ_OWN_STANDING],
    useFactory: (readOwnStanding: ReadOwnStanding) => gateReels(ungated, readOwnStanding)[read],
  }));
}
