/**
 * The measures and colours of a Scroll: a drawn picture above, the words under it. They come from the approved mock. The page is
 * dark in both appearances, because the picture is printed on dark ground and the words stand on the same ground.
 */

/** One size of words: how large at 100 % text size, how large at 200 %, and how far apart the lines are. */
export interface StoryType {
  readonly font: 'display' | 'text';
  readonly weight: 400 | 600 | 800;
  readonly size: number;
  readonly at200: number;
  /** Line height as a share of the size. */
  readonly line: number;
  /** In em. */
  readonly tracking: number;
}

const storyType = {
  told: { font: 'text', weight: 400, size: 19, at200: 28, line: 1.5, tracking: 0 },
  /** A paragraph of a few words. */
  short: { font: 'text', weight: 400, size: 25, at200: 34, line: 1.32, tracking: 0 },
  /** The last paragraph. A long one is set smaller. */
  last: { font: 'display', weight: 800, size: 28, at200: 36, line: 1.14, tracking: -0.012 },
  /** Somebody's own words. The size follows the width of the page and how much is said. */
  quote: { font: 'display', weight: 800, size: 38, at200: 42, line: 1.12, tracking: -0.018 },
  by: { font: 'text', weight: 400, size: 16, at200: 23, line: 1.4, tracking: 0 },
  title: { font: 'display', weight: 800, size: 64, at200: 64, line: 0.95, tracking: -0.028 },
  dek: { font: 'text', weight: 400, size: 18, at200: 24, line: 1.4, tracking: 0 },
  minutes: { font: 'text', weight: 600, size: 15, at200: 20, line: 1.3, tracking: 0 },
  /** The title of what comes next, on the edge of its cover. */
  nextTitle: { font: 'display', weight: 800, size: 54, at200: 54, line: 0.97, tracking: -0.025 },
  nextLabel: { font: 'text', weight: 600, size: 14, at200: 18, line: 1.3, tracking: 0 },
  control: { font: 'text', weight: 600, size: 14, at200: 18, line: 1.3, tracking: 0 },
} as const satisfies Record<string, StoryType>;

export type StoryTypeName = keyof typeof storyType;

export const story = {
  type: storyType,
  colour: {
    /** The page, and the ground of every picture. */
    ground: '#14120D',
    words: '#D9D1BB',
    strong: '#FFFDF2',
    short: '#EFE8D2',
    dek: '#F4EDD8',
    /** The title and its line where the sky behind them is pale. */
    titleOnPale: '#111111',
    dekOnPale: '#38352E',
    control: '#1B1913',
    controlEdge: 'rgba(255,253,242,0.2)',
    track: '#5A5444',
    mark: '#FFE44D',
    markGlow: 'rgba(255,228,77,0.2)',
  },
  /** At most this many words make a paragraph large. */
  shortWords: 9,
  /** Space beside the words. */
  side: { left: 26, right: 26 },
  cover: {
    top: 70,
    left: 24,
    right: 20,
    dekGap: 16,
    /** The longest line of the dek, in em. */
    dekMeasure: 19,
    /** The least a long title and a long dek shrink to. */
    leastTitle: 26,
    leastDek: 17,
    /** The minutes stand under the dek: at the foot of the page are the controls, and under the ground the names in the picture. */
    footGap: 16,
  },
  /** Shares of the height of the page. */
  page: {
    /**
     * Where the ground of the picture lies: low on the cover, in the middle while reading, near the foot under a quotation, and a little
     * higher at the end, where the controls and the next cover need room too. It never goes higher than the least.
     */
    ground: { cover: 0.8, reading: 0.52, quote: 0.9, last: 0.46, least: 0.3 },
    /** Where the middle of what is read rests. */
    middle: { reading: 0.765, quote: 0.45, beside: 0.5 },
    /** How far down the page the first paragraph has its middle. */
    first: 1.425,
    /** The least room of one paragraph. Its middle is that far from the middle of the next one. */
    step: 0.5,
    /** The least space between two paragraphs. */
    between: 0.21,
    /** The room of a quotation: it stays where it is while the page goes on, and its words light up one after another. */
    quote: 1.54,
  },
  /** The width of a picture in its own units, the same as STAGE_WIDTH of the scroll-model. */
  units: 412,
  /** The carved edge of the ground, in units of the picture. Words slide under it. */
  edge: 44,
  /** Free space above and below words that are being read. */
  breath: 16,
  next: { peek: 92, left: 24, top: 24, titleTop: 46 },
  controls: {
    height: 44,
    inset: 12,
    gap: 8,
    radius: 22,
    actionsWidth: 336,
    /** Reading on this far hides the controls, going back this far brings them. */
    hideAfter: 6,
    showAfter: 26,
  },
  share: { height: 48, gap: 14, knob: 28, labelRoom: 64, track: 3 },
  /**
   * From this width the picture stands beside the words. A lower page that is much wider than it is high does the same, and so does a phone
   * on its side: under a picture it has no room for a paragraph. The words keep their least width, in which the row of actions fits, whatever is left for the picture.
   */
  wide: {
    from: 900,
    leastWidth: 600,
    leastShape: 0.85,
    low: { height: 480, leastWidth: 480 },
    picture: 0.52,
    words: 460,
    leastWords: 360,
  },
  progress: 2,
} as const;
