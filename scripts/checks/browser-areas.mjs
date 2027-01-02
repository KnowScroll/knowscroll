/**
 * Which browser specs cover which client folder, for pull requests (`decide.mjs`). Folders are relative
 * to `apps/client`. A changed file also brings the areas of the folders that import it, directly or
 * not, so a folder names only its own area.
 *
 * A folder that is not listed here (`platform`, `providers`, `theme`, `features/shell`, ...) is shared:
 * changing it runs every browser test. `plan.test.mjs` fails when a spec is in no area, or when a
 * folder or a prefix here matches nothing.
 */

/** An area is the spec files whose names start with one of these. */
export const AREAS = {
  universe: ['universe-', 'space-gallery', 'visit-', 'rooms-sky-', 'simpler-', 'friends-'],
  rooms: ['rooms-', 'reader-back-'],
  talk: [
    'talk-',
    'thread-',
    'share-',
    'friends-',
    // These open Conversations or Friends on their way.
    'reader-back-',
    'rooms-links-',
    'rooms-matching-',
    'rooms-private-',
    'rooms-smoke',
    'visit-',
  ],
  reader: [
    'ask-',
    'blocks-',
    'challenge-',
    'covers-',
    'desktop-',
    'document-v3-',
    'encounter-',
    'feedback-',
    'folio-reader-',
    'keep-',
    'live-pictures',
    'made-to-order-',
    'payoff-',
    'quick-answer-',
    'reader-',
    'recording-',
    'scroll-ending-',
    'scroll-fidelity-',
    'scroll-keep-',
    'scroll-motion-',
    'scroll-reader-',
    'share-',
    'simpler-',
    // These open Explore, a Scroll or a Reel on their way.
    'rooms-reels-',
    'talk-banner-',
    'talk-name-card-',
    'thread-scroll-',
    'universe-collection-',
    'universe-empty-sky-',
    'universe-system-finds-',
  ],
  account: [
    'account-',
    'auth-',
    'operator-review-',
    'privacy-',
    // These open the account or the sign-in screens on their way.
    'covers-',
    'friends-',
    'live-pictures',
    'reader-back-',
    'recording-',
    'talk-banner-',
    'talk-seen-',
  ],
  /** The specs of the gallery export. */
  gallery: [
    'folio-gallery',
    'folio-v3-',
    'gallery-',
    'picture-styles',
    'scroll-blocks',
    'scroll-gallery',
    'space-gallery',
    'talk-gallery',
  ],
};

/** These walk many screens, so they run for every change to client source. */
export const EVERY_SCREEN = [
  'a11y-',
  // The wait before every axe check, which the specs of all areas rely on.
  'axe-',
  'appearance-',
  'features-',
  'first-load-',
  'gallery-smoke',
  'keyboard-',
  'reflow-',
  'security-',
  'web-',
];

/**
 * The folder behind each address. `plan.test.mjs` reads the addresses every spec writes out and fails
 * when the spec is not in that folder's area.
 */
export const SCREENS = {
  account: 'features/account',
  conversations: 'features/conversations',
  explore: 'features/explore',
  friends: 'features/friends',
  operator: 'features/operator-review',
  recover: 'features/auth',
  redeem: 'features/auth',
  reel: 'features/reel',
  rooms: 'features/rooms',
  saved: 'features/saved',
  scroll: 'features/scroll',
  signin: 'features/auth',
  threads: 'features/threads',
  universe: 'features/universe',
  visit: 'features/visit',
  welcome: 'features/auth',
};

export const FOLDERS = {
  'app/(auth)': ['account'],
  'app/(tabs)/account': ['account'],
  'app/conversations': ['talk'],
  'app/friends': ['talk'],
  'app/operator': ['account'],
  'app/reel': ['reader'],
  'app/rooms': ['rooms'],
  'app/scroll': ['reader'],
  'app/threads': ['talk'],
  'app/visit': ['universe'],
  'features/access-panel': ['account'],
  'features/account': ['account'],
  'features/auth': ['account'],
  'features/conversations': ['talk'],
  'features/diagnostics': ['reader'],
  'features/emoji': ['talk'],
  'features/encounter': ['reader'],
  'features/explore': ['reader'],
  'features/feedback': ['reader'],
  'features/friends': ['talk'],
  // Importers in the gallery add nothing: it only shows other folders' pieces.
  'features/gallery': ['gallery'],
  'features/notices': ['talk'],
  'features/operator': ['account'],
  'features/operator-reels': ['account'],
  'features/operator-review': ['account'],
  'features/privacy': ['account'],
  'features/reel': ['reader'],
  'features/requests': ['reader'],
  'features/rooms': ['rooms'],
  'features/saved': ['reader'],
  'features/scenarios': ['talk'],
  'features/scroll': ['reader'],
  'features/sharing': ['talk', 'reader'],
  'features/talk-search': ['talk'],
  'features/threads': ['talk'],
  'features/universe': ['universe'],
  'features/visibility': ['account'],
  'features/visit': ['universe'],
};
