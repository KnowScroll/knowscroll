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
  universe: ['universe-', 'space-gallery', 'visit-', 'rooms-sky-'],
  rooms: ['rooms-', 'reader-back-'],
  talk: ['talk-', 'thread-', 'share-', 'friends-'],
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
  ],
  account: ['account-', 'auth-', 'operator-review-', 'privacy-'],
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
export const EVERY_SCREEN = ['a11y-', 'appearance-', 'gallery-smoke', 'keyboard-', 'reflow-', 'security-', 'web-'];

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
