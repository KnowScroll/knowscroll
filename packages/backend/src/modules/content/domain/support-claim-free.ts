import { namesTheGap, splitSentences, statesFigure, wordsOf } from './ask-support.js';
import type { LibraryField } from './library-support.js';

/**
 * Which sentences of a draft claim nothing, so the writer stage's support check does not ask about them (support-repair-check.v2, D-484a). Pure.
 *
 * Why code decides this. The first replay of the check on dev (v1) marked 22 to 51 sentences of every Scroll, the two the readers released included,
 * and a good part of them were sentences no reader would check: titles ("Eight picks, five right: two ways to score a detector"), headings, the dek,
 * signposts ("Check its work.", "Here is a small picture of how they work."), and the words code writes for a picture ("Standing out: Picked as dogs,
 * Dogs."). Asking a model whether a passage "states" them cost a rewrite for nothing and, with the key-word rule, set aside most of what the model
 * answered. What a sentence is (its part and its form) is a thing code can see, so it is decided here, one rule at a time, each with a test.
 *
 * What never counts as claim-free: a sentence that asserts something about the subject. The rules below only look at a sentence's part (a title is not
 * a paragraph) or at a form that cannot assert (an imperative that points at the picture, "Here is ..."). Advice, a cause, a frequency or a figure
 * about the subject is never exempted by them ("Always check the key." has no attention verb; "Look at it, because it is short." has a reason in it).
 */

/** Why a sentence is not asked about. `structure`: a part that names or points. `signpost`: a sentence that only points at the picture or the next step. */
export type ClaimFreeGround = 'structure' | 'signpost';

/** The fields whose sentences are the document's own titles: a title, the dek, a section title, an aside's title. They name what follows. */
const TITLE_FIELDS: ReadonlySet<LibraryField> = new Set(['title', 'dek', 'heading', 'aside-title']);

/**
 * The openings of the sentences `describePicture` writes from a picture's structure alone (`packages/scroll-model/src/v3/describe.ts`): the names
 * of what stands out, the order of the steps, the places, the kind of chart. They list the picture's own labels and say nothing about the subject.
 * What is left out here is what carries data: a grid's rows and a lit part's note ("Picked as dogs, Cats: These are the false positives."),
 * a chart's values, the links, the flows and the marks. Those state something and are checked like any sentence.
 */
const PICTURE_SCAFFOLD: readonly RegExp[] = [
  /^Standing out: /u,
  /^In order: /u,
  /^In a ring, in order: /u,
  /^Around .+, in order: /u,
  /^Joined: /u,
  /^Places: /u,
  /^Ways: /u,
  /^Between .+/u,
  /^Amounts moving between: /u,
  /^The list: /u,
  /^Bar chart\.$/u,
  /^Line chart\.$/u,
  /^A sketch, not to scale\.$/u,
  /^Rows of cells, one under another, as it changes\.?$/u,
  /^A table: .+ down, .+ across\.?$/u,
  /^The table shows: /u,
  /^A timeline of .+, from top to bottom\.?$/u,
  /^A scatter of /u,
  /^Groups: /u,
  /^Shaded: /u,
  /^The place: /u,
  /^The others: /u,
  /^A route, in order: /u,
];

/** What the words of a sentence stand for once the case, the punctuation at its end and the spacing are set aside, so a title and its sentence compare equal. */
export const plainWordsOf = (text: string): string => wordsOf(text).join(' ');

/** The sentences of a picture's own title and caption, as words (`plainWordsOf`), which are what it is called and what it is drawn after: they describe the drawing. */
export function pictureOwnWords(picture: {
  readonly title: string;
  readonly caption?: string | undefined;
}): ReadonlySet<string> {
  return new Set(
    [...splitSentences(picture.title), ...splitSentences(picture.caption ?? '')]
      .map(plainWordsOf)
      .filter((text) => text !== ''),
  );
}

/** The verbs of a sentence that points the reader's attention and asserts nothing. A figure in such a sentence refers to one already given ("Look at the eight picks."). */
const POINTING_VERBS = 'look|notice|see|follow|start|begin|compare|tap|press|click|drag|flip';
/** The verbs that set a scene or an example: a figure in their sentence is the writer's own ("Imagine a lake with 40 fish."), so it is judged. */
const SCENE_VERBS = 'imagine|picture|think|consider|suppose|take a look';
/** Words that turn an imperative into a reason, a condition, a rule or advice: any of them and the sentence says something. */
const ASSERTING =
  /\b(?:because|since|so|before|until|unless|if|whenever|otherwise|always|never|must|should|need|needs|have to|has to|ought|rule|best|better|worse|only|too|enough|which|but|although|though|while|whereas|yet)\b/iu;
/** A second clause or a "notice that ...": what follows states something. */
const CLAUSE = /[:;—–]|\b(?:notice|see|note|look)\s+that\b/iu;
const LEAD_IN = String.raw`(?:(?:now|next|first|then|so|and|but|also|okay|ok),?\s+)?`;
const POINTING = new RegExp(String.raw`^${LEAD_IN}(?:${POINTING_VERBS})\b`, 'iu');
const SCENE = new RegExp(String.raw`^${LEAD_IN}(?:${SCENE_VERBS})\b`, 'iu');
/** "Check its work." and no other use of "check": it points at what was just drawn. A "check that ..." or "check whether ..." is advice or a claim. */
const CHECK_WORK =
  /^(?:(?:now|next|then),?\s+)?check\s+(?:its|their|the|this|that|each)\s+(?:work|picks?|answers?|results?|steps?|boxes|rows?|cells?|numbers?)\.?$/iu;
const HERE = /^here(?:\s+is|\s+are|['’]s)\b/iu;
const LET_US = /^let(?:['’]s|\s+us)\b/iu;

/** The most words a signpost has. A longer sentence is a statement however it opens. */
export const MAX_SIGNPOST_WORDS = 12;

/** Whether a sentence of a paragraph, a plainer restatement or an aside is a pointer: an imperative or a "Here is ..." that claims nothing. */
export function isSignpost(text: string): boolean {
  const trimmed = text.trim();
  const words = wordsOf(trimmed).length;
  if (words === 0 || words > MAX_SIGNPOST_WORDS) return false;
  if (/[?]$/u.test(trimmed) || ASSERTING.test(trimmed) || CLAUSE.test(trimmed)) return false;
  if (CHECK_WORK.test(trimmed)) return true;
  if (POINTING.test(trimmed)) return true;
  // A scene-setting imperative may carry no figure: "Imagine a photograph with ten cats." sets an example whose facts a passage must give.
  if (SCENE.test(trimmed)) return !statesFigure(trimmed) && words <= 7;
  if (HERE.test(trimmed) || LET_US.test(trimmed)) return !statesFigure(trimmed);
  return false;
}

/** The fields whose sentences are prose of the Scroll: a signpost can stand in them. A quotation, a picture's words and the closing sum-up are not signposts. */
const PROSE_FIELDS: ReadonlySet<LibraryField> = new Set(['paragraph', 'simple', 'aside-text']);

/** What shows a sentence claims nothing: its part (a title), or a form that cannot assert (a picture's structure, a pointer). `ownWords` are the picture's own title and caption (`pictureOwnWords`) for a picture's sentence. */
export function claimFreeGround(
  sentence: { readonly field: LibraryField; readonly text: string },
  ownWords?: ReadonlySet<string>,
): ClaimFreeGround | undefined {
  if (TITLE_FIELDS.has(sentence.field)) return 'structure';
  if (sentence.field === 'point') {
    if (PICTURE_SCAFFOLD.some((pattern) => pattern.test(sentence.text.trim()))) return 'structure';
    return ownWords?.has(plainWordsOf(sentence.text)) === true ? 'structure' : undefined;
  }
  // A plain admission of what the pages do not say ("The pages do not say why.") is about the passages, not the subject (D-266).
  if (PROSE_FIELDS.has(sentence.field) && (isSignpost(sentence.text) || namesTheGap(sentence.text))) return 'signpost';
  return undefined;
}
