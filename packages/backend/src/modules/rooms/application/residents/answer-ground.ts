import {
  MIN_SHARED_WORDS,
  contentStems,
  sharedStems,
  splitSentences,
  type LibraryPassageSource,
  type ReadLibraryPassages,
} from '../../../content/public.js';
import {
  GROUND_MAX_PASSAGES,
  GROUND_MAX_PER_ASSET,
  GROUND_PASSAGE_CHARS,
  handleOf,
  type GroundPassage,
} from '../../domain/residents/answer-support.js';
import { KEPT_OUT_MESSAGE, KEPT_OUT_TOPIC } from '../../domain/membership.js';
import type { ContributionMaterial } from './inhabitant-role.js';
import type { RoomTopic } from '../ports.js';

/**
 * What a resident's answer is matched against (#1009). The passages must fit the words being answered: the talk around them only
 * breaks a near tie, so the chatter before a question cannot push out the passage on the question.
 */
export interface GroundAsk {
  /** The message being answered (the newest, when the ask points at none), or the idea a starter or a scene speaks to. */
  readonly focus: string;
  /** The discussion's title, the title of the content it is about and the messages just before the focus. */
  readonly context: string;
}

/**
 * The library passages a resident may rest an answer on (D-301): read from admitted library Scrolls under the room's topic and
 * chosen by code for the words being answered. Reads shared public content outside every transaction; nothing here names a
 * person, a room or a message to the library.
 */
export type ReadGround = (topic: RoomTopic, ask: GroundAsk) => Promise<readonly GroundPassage[]>;

/** How many Scrolls of the topic one answer looks through. */
const SCROLLS_READ = 100;

/** How many messages before the one being answered are read as its context ("Why?" means what the message before it asked). */
const CONTEXT_BEFORE_FOCUS = 2;

/** What a key word of the context adds, as a share of its rarity (a key word of the focus adds all of its rarity). */
const CONTEXT_WEIGHT = 0.25;
/**
 * The most the whole context adds to a stop, as a share of the rarity of the focus's rarest key word: however much of the earlier
 * talk a stop holds, it never outweighs one more word of the question.
 */
const CONTEXT_CAP = 0.5;
/** What a key word of the focus adds when it is in the Scroll's title but not in the passage itself. */
const TITLE_WEIGHT = 0.5;

const isPlaceholder = (text: string): boolean => text === KEPT_OUT_MESSAGE || text === KEPT_OUT_TOPIC;

const joined = (texts: readonly (string | undefined)[]): string =>
  texts.filter((text): text is string => text !== undefined && text !== '' && !isPlaceholder(text)).join('\n');

/**
 * The words a question is matched against: the focus is the message being answered (the newest when the ask points at no message);
 * the context is the discussion's title, the title of the content it is about and the two messages before the focus. Keep-out has
 * already replaced a kept-out member's words by a placeholder, and a placeholder says nothing about a subject, so it is left out.
 */
export function groundAskOf(
  material: Pick<ContributionMaterial, 'discussionTitle' | 'content' | 'messages' | 'focus'>,
): GroundAsk {
  const focusAt = material.focus === undefined ? material.messages.length - 1 : material.focus - 1;
  const before = material.messages.slice(Math.max(0, focusAt - CONTEXT_BEFORE_FOCUS), Math.max(0, focusAt));
  return {
    focus: joined([material.messages[focusAt]?.text]),
    context: joined([material.discussionTitle, material.content?.title, ...before.map((message) => message.text)]),
  };
}

/**
 * The stretch of a stop's own sentences, at most `GROUND_PASSAGE_CHARS` characters, that fits `about` best: the sentence that
 * shares the most key words with it (with `context`, when given, breaking a tie), grown towards its neighbours while there is
 * room. A stop that fits whole is kept whole. The words are the stop's own, in order and unchanged, so a quote of them is in the
 * stop.
 */
export function windowOf(stop: string, about: string, context = ''): string {
  if (stop.length <= GROUND_PASSAGE_CHARS) return stop;
  const sentences = splitSentences(stop);
  if (sentences.length === 0) return '';
  let best = 0;
  let bestScore = -1;
  let bestTie = -1;
  sentences.forEach((sentence, index) => {
    const score = sharedStems(sentence, about);
    const tie = context === '' ? 0 : sharedStems(sentence, context);
    if (score > bestScore || (score === bestScore && tie > bestTie)) {
      best = index;
      bestScore = score;
      bestTie = tie;
    }
  });
  let from = best;
  let to = best;
  let length = sentences[best]!.length;
  for (let grow = true; grow;) {
    grow = false;
    for (const next of [to + 1, from - 1]) {
      const sentence = sentences[next];
      if (sentence === undefined || length + 1 + sentence.length > GROUND_PASSAGE_CHARS) continue;
      if (next > to) to = next;
      else from = next;
      length += 1 + sentence.length;
      grow = true;
    }
  }
  const window = sentences.slice(from, to + 1).join(' ');
  return window.length <= GROUND_PASSAGE_CHARS ? window : window.slice(0, GROUND_PASSAGE_CHARS).trimEnd();
}

interface Candidate {
  readonly source: LibraryPassageSource;
  readonly blockId: string;
  readonly text: string;
  readonly score: number;
  readonly order: number;
}

/**
 * How much each key word says, among the stops read: `ln(1 + stops / stops that hold it)`. A word nearly every stop of the topic
 * uses ("web" in computing) says little about which stop fits; a word few stops use says much.
 */
function rarityOf(sources: readonly LibraryPassageSource[]): (stem: string) => number {
  const holding = new Map<string, number>();
  let stops = 0;
  for (const source of sources)
    for (const block of source.blocks) {
      stops += 1;
      for (const stem of contentStems(block.text)) holding.set(stem, (holding.get(stem) ?? 0) + 1);
    }
  return (stem) => Math.log(1 + stops / Math.max(1, holding.get(stem) ?? 0));
}

/**
 * The passages of these Scrolls that fit the ask, best first, as a resident is offered them (#1009).
 *
 * - A stop counts when its best stretch holds at least two key words of the ask, focus and context together (all of them when the
 *   ask has fewer), and at least one of them is the focus's: it is about the conversation and on the question, so a follow-up that
 *   names one thing ("the laser part") is matched with the question before it.
 * - Its score is the rarity of each focus word it holds, plus half the rarity of a focus word the Scroll's title holds and the stop
 *   does not, plus a quarter of the rarity of each context word it holds, the context adding at most half the rarity of the
 *   focus's rarest word in all: the talk around a question orders stops that hold the same words of it, and never outweighs one
 *   more word of the question.
 * - The stretch of a long stop is the one around the sentence that holds the most focus words, the context breaking a tie.
 * - A focus with no key word ("Why?") is the context: what it asks is what was said before it.
 * - The best scores come first, with the Scrolls' and the stops' own order breaking a tie. No Scroll gives more than
 *   `GROUND_MAX_PER_ASSET`, and there are at most `GROUND_MAX_PASSAGES` in all.
 *
 * Deterministic: the same library and the same words choose the same passages, which a redelivered job relies on.
 */
export function chooseGround(sources: readonly LibraryPassageSource[], ask: GroundAsk): readonly GroundPassage[] {
  const bare = contentStems(ask.focus).size === 0;
  const focus = bare ? ask.context : ask.focus;
  const focusStems = contentStems(focus);
  if (focusStems.size === 0) return [];
  const contextStems = bare ? [] : [...contentStems(ask.context)].filter((stem) => !focusStems.has(stem));
  const needed = Math.min(MIN_SHARED_WORDS, focusStems.size + contextStems.length);
  const rarity = rarityOf(sources);
  const contextCap = CONTEXT_CAP * Math.min(...[...focusStems].map(rarity));
  const context = bare ? '' : ask.context;
  const candidates: Candidate[] = [];
  let order = 0;
  for (const source of sources) {
    const titleStems = contentStems(source.title);
    for (const block of source.blocks) {
      order += 1;
      const text = windowOf(block.text, focus, context);
      const stems = contentStems(text);
      let held = 0;
      let score = 0;
      for (const stem of focusStems)
        if (stems.has(stem)) {
          held += 1;
          score += rarity(stem);
        } else if (titleStems.has(stem)) score += TITLE_WEIGHT * rarity(stem);
      if (held === 0) continue;
      let alongside = 0;
      let fromContext = 0;
      for (const stem of contextStems)
        if (stems.has(stem)) {
          alongside += 1;
          fromContext += CONTEXT_WEIGHT * rarity(stem);
        }
      if (held + alongside < needed) continue;
      candidates.push({
        source,
        blockId: block.blockId,
        text,
        score: score + Math.min(fromContext, contextCap),
        order,
      });
    }
  }
  candidates.sort((first, second) => second.score - first.score || first.order - second.order);
  const perAsset = new Map<string, number>();
  const chosen: GroundPassage[] = [];
  for (const candidate of candidates) {
    const taken = perAsset.get(candidate.source.assetId) ?? 0;
    if (taken >= GROUND_MAX_PER_ASSET) continue;
    perAsset.set(candidate.source.assetId, taken + 1);
    chosen.push({
      handle: handleOf(chosen.length),
      assetId: candidate.source.assetId,
      assetRevision: candidate.source.assetRevision,
      blockId: candidate.blockId,
      text: candidate.text,
    });
    if (chosen.length === GROUND_MAX_PASSAGES) break;
  }
  return chosen;
}

/** The ground reader over the library's prose read (`ReadLibraryPassages`). The read is shared content and happens outside any transaction. */
export const makeReadGround =
  (readPassages: ReadLibraryPassages): ReadGround =>
  async (topic, ask) =>
    ask.focus.trim() === '' && ask.context.trim() === ''
      ? []
      : chooseGround(await readPassages(topic, SCROLLS_READ), ask);
