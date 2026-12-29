import type { PersonalScopeTx } from '../../identity/public.js';
import type { AssetKind } from '../domain/provenance.js';
import type { ReadingFacts } from '../domain/reading-facts.js';
import type { ContentRef } from './content-ref.js';

export { PROVENANCE_KINDS, type AssetKind, type ProvenanceKind } from '../domain/provenance.js';
export { type ReadingFacts } from '../domain/reading-facts.js';
export { PLAY_LEVELS, type EncounterTraits, type PlayLevel } from '../domain/traits.js';
export {
  makeImportEditorialScroll,
  type ImportEditorialScroll,
  type ImportEditorialScrollResult,
  type ImportOutcome,
  type ImportRefusal,
} from '../application/import-editorial-scroll.js';
/** The facts an action command needs about its target asset. */
export interface AssetForAction {
  readonly revision: number;
  readonly admitted: boolean;
  /**
   * Present when the caller named a revision: whether that revision exists and the review gate has not
   * held or rejected it (D-138). A revision the gate withheld was never served, so nobody has met it.
   */
  readonly revisionReleased?: boolean;
}
/**
 * Port: read one asset inside the caller's personal transaction (no lock). With `revision`, also whether
 * that exact revision may be named by a caller (`revisionReleased`).
 */
export type FindAssetForAction = (
  scope: PersonalScopeTx,
  assetId: string,
  revision?: number,
) => Promise<AssetForAction | undefined>;
export const FIND_ASSET_FOR_ACTION = Symbol('content.findAssetForAction');
/** An asset as opening it needs to know it: what it is, its current revision, whether it is admitted. */
export interface OpenableAsset {
  readonly assetId: string;
  readonly kind: AssetKind;
  /** The asset's current revision. */
  readonly revision: number;
  readonly admitted: boolean;
  /** `integrity.sha256` of the current revision's document; undefined when no stored revision exists. */
  readonly documentSha256: string | undefined;
}
/**
 * Port: the asset's current revision for opening it, read inside the caller's personal
 * transaction (no lock: assets are shared and withdrawal need not wait for personal commands).
 * `undefined` when the asset does not exist.
 */
export type FindOpenableAsset = (scope: PersonalScopeTx, assetId: string) => Promise<OpenableAsset | undefined>;
export const FIND_OPENABLE_ASSET = Symbol('content.findOpenableAsset');
/**
 * Port: the reading facts of one stored Scroll revision (block weights, owner of each nested block,
 * the reading estimate), read inside the caller's personal transaction. `undefined` when the
 * revision does not exist or is not a Scroll. Old derived versions are recovered from the immutable document; an unsupported stored document raises a typed operational failure.
 */
export type ReadScrollReadingFacts = (
  scope: PersonalScopeTx,
  assetId: string,
  revision: number,
) => Promise<ReadingFacts | undefined>;
export const READ_SCROLL_READING_FACTS = Symbol('content.readScrollReadingFacts');
/**
 * One call of a `scroll-document.v2`: the stop, what it asks and offers, which option is right and what the reveal
 * says. The server judges a locked pick from it, and a thread shows the question to everyone and the rest at the reveal.
 */
export interface ScrollCallFacts {
  readonly stopId: string;
  readonly kind: 'call_it' | 'final_call';
  readonly optionCount: number;
  /** The question, as the reader sees it. */
  readonly prompt: string;
  /** The options, as the reader sees them, in order; `optionCount` of them. */
  readonly options: readonly string[];
  /** Zero-based index of the right option. Never sent to another module's ranking or planning (D-063). */
  readonly answer: number;
  /** Why the answer is what it is: shown after the lock, to everyone. */
  readonly explain: string;
  /** The warm second look shown after a wrong pick. */
  readonly twist: string;
  /**
   * The option that is the common wrong guess and the label of the source that says so, only when the source was
   * reviewed by a person: an unreviewed label is never given (admission requires it, so this is the same rule the
   * reader applies). Authored with the recipe, never counted from what people picked (D-157).
   */
  readonly commonGuess: { readonly option: number; readonly source: string } | undefined;
}
/** What a Scroll revision awards when its Final call is locked: the stable key and the name the reader sees (D-188). */
export interface ScrollLandmarkFacts {
  readonly key: string;
  readonly name: string;
}
/** What play needs of one Scroll revision: its calls, and the landmark its Final call awards (none for most). */
export interface ScrollPlayFacts {
  readonly calls: readonly ScrollCallFacts[];
  readonly landmark: ScrollLandmarkFacts | undefined;
}
/**
 * Port: the calls and the landmark of one stored Scroll revision, read from its immutable document
 * inside the caller's personal transaction. `undefined` when the revision does not exist, is not a
 * `scroll-document.v2`, is held or rejected by the review gate (D-138), or belongs to an asset that is not admitted (withdrawn, D-418);
 * no calls when it has none.
 */
export type ReadScrollPlayFacts = (
  scope: PersonalScopeTx,
  assetId: string,
  revision: number,
) => Promise<ScrollPlayFacts | undefined>;
export const READ_SCROLL_PLAY_FACTS = Symbol('content.readScrollPlayFacts');
/**
 * Port: the same facts for a question people have already put to each other. It also reads a revision that a newer format retired (D-435):
 * nobody is given that Scroll any more, but the question was sent, and stays readable where it was sent (D-535). Never for a new question.
 */
export const READ_SENT_SCROLL_PLAY_FACTS = Symbol('content.readSentScrollPlayFacts');
/** What "Ask from here" needs of one stop of a Scroll revision: where it is and what the Scroll itself suggests asking. */
export interface ScrollAskFacts {
  /** The Scroll's own title: public, shown to the writer as the subject. */
  readonly title: string;
  /** The words of the stop the question was asked from. */
  readonly stopText: string;
  /** The questions the Scroll invites, authored with it and checked with it (one to three). */
  readonly suggestions: readonly string[];
}
/**
 * Port: the ask facts of one stop of an exact Scroll revision, read from its immutable document inside the caller's
 * personal transaction. `undefined` when the revision does not exist, is not a `scroll-document.v2`, is held or
 * rejected by the review gate (D-138), belongs to an asset that is not admitted (withdrawn, D-418), or has no stop with that ID: an anchor that is not in the revision is no anchor.
 */
export type ReadScrollAskFacts = (
  scope: PersonalScopeTx,
  ref: ContentRef,
  stopId: string,
) => Promise<ScrollAskFacts | undefined>;
export const READ_SCROLL_ASK_FACTS = Symbol('content.readScrollAskFacts');
/** One passage a Quick answer may rest on: a read stop of the Scroll, under its own ID. */
export interface QuickAnswerPassage {
  readonly stopId: string;
  readonly text: string;
}
/** What a Quick answer (D-253) may rest on: the Scroll's title and the words the reader has reached, no more. */
export interface ScrollQuickAnswerFacts {
  readonly title: string;
  /** The words of the read stops up to and including the anchored one, in reading order; the last is the anchor. */
  readonly passages: readonly QuickAnswerPassage[];
  /**
   * The anchored stop's plainer words (D-085), where its format has them: a reader may select inside them, so they count as the stop's own.
   */
  readonly anchorSimple?: string;
}
/**
 * Port: the passages a Quick answer asked from one stop of an exact Scroll revision may rest on, read from its
 * immutable document inside the caller's personal transaction. Never a stop after the anchor and never a call, so the
 * answer cannot spoil what the person has not reached. `undefined` when the revision does not exist, is not a
 * `scroll-document.v2`, is held or rejected by the review gate (D-138), belongs to an asset that is not admitted (withdrawn, D-418), or the
 * anchor is not a read stop of it.
 */
export type ReadScrollQuickAnswerFacts = (
  scope: PersonalScopeTx,
  ref: ContentRef,
  stopId: string,
) => Promise<ScrollQuickAnswerFacts | undefined>;
export const READ_SCROLL_QUICK_ANSWER_FACTS = Symbol('content.readScrollQuickAnswerFacts');
