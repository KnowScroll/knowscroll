/**
 * Shared-public records of Reels from cutroom-v2. None references an account, a universe or a person, so both personal erasers leave
 * them alone. The copied files are `content.media_objects` and `content.reel_imports` rows, declared with the other Reel stores.
 */
export const contentCutroomV2Stores = [
  {
    table: 'content.cutroom_v2_orders',
    owner: 'content',
    retention: 'one business run per twin revision and kind; kept with the Reel it made',
  },
  {
    table: 'content.cutroom_v2_attempts',
    owner: 'content',
    retention:
      'immutable ledger of what was asked of cutroom-v2, what it answered and what it cost; kept as spend history',
  },
] as const;
