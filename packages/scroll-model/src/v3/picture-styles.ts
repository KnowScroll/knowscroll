/**
 * The picture styles and which one a topic draws in. Every Scroll of one topic is drawn in the same style, so a series
 * of Scrolls looks like one hand made it (owner, Q34: a series is all the Scrolls of one topic). Pure and shared:
 * the server sends the choice with the Scroll, the operator's review screen computes it the same way.
 */

/** The nine styles a Scroll's pictures can be drawn in (owner, Q33: keep all nine). `mix` is "Ink sketch", round 5's look. */
export const PICTURE_STYLE_IDS = [
  'ink',
  'sketch',
  'blueprint',
  'chalk',
  'riso',
  'engraving',
  'cutout',
  'notebook',
  'mix',
] as const;

export type PictureStyleId = (typeof PICTURE_STYLE_IDS)[number];

/**
 * The fixed style of each topic of today's catalogue. Fixed so a reader never sees a topic change its look. The topics of
 * one system all differ, and no style is used more than three times (twenty-four topics over nine styles; D-481, D-518).
 */
const STYLE_OF_CATALOGUE_TOPIC: Readonly<Record<string, PictureStyleId>> = {
  'earth.seasons': 'notebook',
  'earth.tides': 'cutout',
  'earth.greenhouse-effect': 'engraving',
  'space.stars': 'engraving',
  'space.exoplanets': 'mix',
  'space.black-holes': 'chalk',
  'machine-learning.attention': 'ink',
  'machine-learning.transformers': 'blueprint',
  'machine-learning.training': 'chalk',
  'machine-learning.efficiency': 'sketch',
  // The three topics of #895 (D-481): every style that suits Machine learning was taken by its first four topics, so the
  // new three take the styles no other Machine learning topic draws in (riso, cutout, notebook).
  'machine-learning.recommender-systems': 'riso',
  'machine-learning.reinforcement-learning': 'cutout',
  'machine-learning.model-evaluation': 'notebook',
  'human-body.heart-and-blood': 'notebook',
  'human-body.nervous-system': 'sketch',
  'human-body.immune-system': 'cutout',
  'computing.web-requests': 'riso',
  'computing.browsers': 'blueprint',
  'computing.algorithms': 'mix',
  'history.industrial-revolution': 'riso',
  // The four topics of #1065 (D-518). History's second topic takes ink, the one style that suits History and was used once; the
  // three How things work topics take the plain drawing styles that suit machines, forces and measures (blueprint, chalk, sketch).
  'history.true-stories': 'ink',
  'how-things-work.everyday-mechanisms': 'blueprint',
  'how-things-work.forces-at-work': 'chalk',
  'how-things-work.shapes-and-distances': 'sketch',
};

/** The topics the fixed table names, for tests that check it against the catalogue. */
export const CATALOGUE_PICTURE_STYLE_TOPICS: readonly string[] = Object.keys(STYLE_OF_CATALOGUE_TOPIC);

/** The styles that suit a system, for a topic the table does not name (topics grow). A system not listed suits every style. */
const SUITS_OF_SYSTEM: Readonly<Record<string, readonly PictureStyleId[]>> = {
  earth: ['notebook', 'cutout', 'engraving'],
  space: ['chalk', 'blueprint', 'engraving', 'notebook'],
  'machine-learning': ['ink', 'sketch', 'blueprint', 'chalk'],
  'human-body': ['sketch', 'cutout', 'engraving', 'notebook'],
  computing: ['blueprint', 'riso'],
  history: ['ink', 'riso', 'engraving', 'notebook'],
  'how-things-work': ['blueprint', 'chalk', 'sketch', 'ink'],
};

/** The styles that suit the system of a topic id: the part before its first dot. */
export function pictureStylesSuiting(topicId: string): readonly PictureStyleId[] {
  const dot = topicId.indexOf('.');
  const system = dot === -1 ? topicId : topicId.slice(0, dot);
  // An own-property check keeps a system named `constructor` or `__proto__` from reading the prototype.
  return Object.hasOwn(SUITS_OF_SYSTEM, system) ? (SUITS_OF_SYSTEM[system] ?? PICTURE_STYLE_IDS) : PICTURE_STYLE_IDS;
}

/** 32-bit FNV-1a of the UTF-16 code units of `text`: the same on every machine, so a grown topic's style never moves. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * The style a topic's Scrolls are drawn in. A catalogue topic has its fixed style; a topic added later gets a stable
 * choice among the styles that suit its system, picked by a hash of its id. No topic gives no style.
 */
export function pictureStyleOfTopic(topicId: string | undefined): PictureStyleId | undefined {
  if (topicId === undefined) return undefined;
  if (Object.hasOwn(STYLE_OF_CATALOGUE_TOPIC, topicId)) return STYLE_OF_CATALOGUE_TOPIC[topicId];
  const suits = pictureStylesSuiting(topicId);
  return suits[fnv1a(topicId) % suits.length];
}
