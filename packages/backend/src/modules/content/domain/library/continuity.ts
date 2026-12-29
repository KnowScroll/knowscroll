import type { RecipeKey } from './index.js';

/**
 * An ordered run of library Scrolls inside one planet, where each part builds on the one before it.
 * Declared by recipe key; the admission command resolves each key to the Scroll revision currently
 * admitted for it. Only declare an order a recipe's brief supports.
 */
export interface LibrarySeries {
  /** Stable series identity (`content.series_units.series_id`). Never reused for another run. */
  readonly id: string;
  /** Part 1 first. Two to four parts, all on one planet, no recipe in two series. */
  readonly parts: readonly RecipeKey[];
}

/** A "related perspective" move: another explanation, not the next part. One per source recipe. */
export interface LibraryRelatedLink {
  readonly from: RecipeKey;
  readonly to: RecipeKey;
  /** What waits there, in a few words of its story. Never the name of a lesson. */
  readonly label: string;
}

/**
 * The series of the library. Every part is a whole story of its own; the comment says what one shows that the next goes on from.
 */
export const LIBRARY_SERIES: readonly LibrarySeries[] = [
  // The tilt comes first, then the end of the Earth that is turned away, then a planet that lies on its side (D-125).
  // seasons-limits keeps its facet and is reached as a related move.
  { id: 'library.earth.seasons', parts: ['seasons', 'seasons-hemispheres', 'seasons-elsewhere'] },
  // What pulls on the sea first; then the Moon and the Sun in one line, and a bay that makes the same pull higher.
  { id: 'library.earth.tides', parts: ['tides', 'tides-spring-neap', 'tides-coasts'] },
  // Which gases hold heat back, then the air measured year after year, then the box that the idea came from.
  {
    id: 'library.earth.greenhouse-effect',
    parts: ['greenhouse-radiation', 'greenhouse-balance', 'greenhouse-limits'],
  },
  // What makes a star shine, then what becomes of a heavy one when that is over.
  { id: 'library.space.stars', parts: ['stars-fusion', 'stars-lifecycle'] },
  // How a word looks at the others, one sentence in which that decides, then a talk that is too long for it.
  {
    id: 'library.machine-learning.attention',
    parts: ['attention-mechanism', 'attention-example', 'attention-limits'],
  },
  // Learning from examples, one small step of it, then a machine that had learned its examples too well.
  {
    id: 'library.machine-learning.training',
    parts: ['training-by-example', 'gradient-descent', 'overfitting'],
  },
  // People who describe every song, then people with the same taste, then the race for the best guess. Cold start is a related move, not a part.
  {
    id: 'library.machine-learning.recommender-systems',
    parts: ['filtering-approaches', 'similar-users', 'latent-factors'],
  },
  // A move that only pays much later, then a program that wins the score and misses the point.
  { id: 'library.machine-learning.reinforcement-learning', parts: ['discounted-reward', 'reward-hacking'] },
  // A false alarm, then what it costs to miss nothing, then a horse that was right for the wrong reason.
  {
    id: 'library.machine-learning.model-evaluation',
    parts: ['confusion-matrix', 'precision-recall', 'accuracy-paradox'],
  },
  // The signal along one nerve, then the gap it has to cross.
  { id: 'library.human-body.nervous-system', parts: ['action-potential', 'synapse-signalling'] },
  // The cells that eat, the medicine that only knows one enemy, then what the body remembers.
  {
    id: 'library.human-body.immune-system',
    parts: ['innate-immunity', 'adaptive-immunity', 'immune-memory'],
  },
  // A browser looks the name up before it opens the private connection.
  { id: 'library.computing.web-requests', parts: ['dns-lookup', 'https-handshake'] },
  // How work grows with its size, then a way to find a thing in which it does not grow.
  { id: 'library.computing.algorithms', parts: ['big-o-growth', 'hash-tables'] },
  // Iron without wood, the mill that was built with it, then the town of mills.
  {
    id: 'library.history.industrial-revolution',
    parts: ['industrial-causes', 'factory-system', 'industrial-towns'],
  },
];

/**
 * Related perspectives: a different facet of the same planet, or a planet the brief itself leans on.
 * The model has one related slot per source revision, so a recipe appears as `from` at most once.
 */
export const LIBRARY_RELATED: readonly LibraryRelatedLink[] = [
  { from: 'seasons-elsewhere', to: 'seasons-limits', label: 'The year the summer did not come' },
  { from: 'greenhouse', to: 'greenhouse-limits', label: 'A box with glass lids, up on a mountain' },
  { from: 'stars-colour-brightness', to: 'stars-lifecycle', label: 'The star that is too heavy' },
  { from: 'stars-lifecycle', to: 'black-hole-formation', label: 'The flashes nobody could place' },
  { from: 'black-hole-formation', to: 'stars-lifecycle', label: 'What a student worked out on a ship' },
  { from: 'black-hole-horizon', to: 'black-hole-evidence', label: 'A bet about a black hole' },
  { from: 'black-hole-evidence', to: 'black-hole-horizon', label: 'The line nothing comes back over' },
  { from: 'exoplanet-transit', to: 'exoplanet-habitable-zone', label: 'The planet that was not there' },
  { from: 'exoplanet-habitable-zone', to: 'exoplanet-transit', label: 'The star that wobbled' },
  { from: 'exoplanet-kinds', to: 'exoplanet-habitable-zone', label: 'The planet that was not there' },
  { from: 'attention-limits', to: 'long-input-cost', label: 'The man who sold network cards' },
  { from: 'long-input-cost', to: 'attention-mechanism', label: 'The paper named after a Beatles song' },
  { from: 'transformer-architecture', to: 'attention-mechanism', label: 'The paper named after a Beatles song' },
  { from: 'mixture-of-experts', to: 'long-input-cost', label: 'The man who sold network cards' },
  { from: 'token-embeddings', to: 'subword-tokens', label: 'The word it could not repeat' },
  { from: 'subword-tokens', to: 'token-embeddings', label: 'Words and the company they keep' },
  { from: 'cold-start', to: 'filtering-approaches', label: 'Paid to listen to every song' },
  { from: 'reinforcement-loop', to: 'discounted-reward', label: 'A stone where nobody would put it' },
  { from: 'roc-threshold', to: 'precision-recall', label: 'The librarian nobody wanted to hear' },
  { from: 'cardiac-cycle', to: 'blood-pressure', label: 'A horse and a glass tube' },
  { from: 'blood-pressure', to: 'cardiac-cycle', label: 'A tube into his own heart' },
  { from: 'oxygen-transport', to: 'cardiac-cycle', label: 'A tube into his own heart' },
  { from: 'reflex-arc', to: 'action-potential', label: 'A wire inside the nerve of a squid' },
  { from: 'rendering-pipeline', to: 'event-loop', label: 'A language made in ten days' },
  { from: 'event-loop', to: 'rendering-pipeline', label: 'The smile no browser could draw' },
  { from: 'hybrid-sorting', to: 'big-o-growth', label: 'What a student showed within a week' },
  { from: 'steam-power', to: 'factory-system', label: 'The mill in a man’s head' },
  { from: 'industrial-causes', to: 'industrial-debate', label: 'The Emperor who had no need of machines' },
  { from: 'industrial-debate', to: 'industrial-causes', label: 'Iron for cooking pots' },
];
