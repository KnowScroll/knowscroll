import { parseDocumentV3, type ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import type { WrittenScrollV3 } from '@knowscroll/scroll-model/producer';
import type { ContextItem, ReasoningRole } from '../../../reasoning/public.js';
import type { CompileOutcome } from '../application/ports.js';
import { UNSUPPORTED_HINTS, type SentenceUnderCheck } from '../domain/ask-support.js';
import type { LibrarySentence, LibrarySentenceResult } from '../domain/library-support.js';
import { claimFreeGround, pictureOwnWords } from '../domain/support-claim-free.js';
import { LIBRARY_SUPPORT_ROLE_ID, libraryEvidenceOf, type LibraryEvidence } from './library-support.js';
import { sentencesOfScrollV3 } from './library-support-v3.js';
import { SUPPORT_REPAIR_CHECK_VERSION } from './support-repair-check.js';
import type { RoleReceipt } from './types.js';

/**
 * The support repair of the writer stage (#895, D-484). A document v3 draft is checked, sentence by sentence, against the passages its own part cites,
 * before the take is held. A sentence no cited passage states goes back to the writer once, in a request that quotes the sentence and the passages it
 * cites and asks to cut it or say it from a passage; the repaired draft is checked again, and a take that still has an unsupported sentence is rejected.
 *
 * Why before holding. Of 40 Scrolls a careful reader read against their cited passages on 10 and 11 December, 2 passed, and the usual fault of both
 * writers was a small sentence no cited passage states ("Nothing needs to be broken at either end."; "People often call it the service's algorithm." where
 * the passage says "sometimes"). The checks a take met before were all of another kind: the compile checks structure, copying and figures (a sentence
 * that says nothing false and copies nothing passes), the answer check of a document v3 has no calls and records `passed` with no request, and the library
 * support check runs after the Scroll is held, informs a person who does not see its verdict, and stops nothing. This check is the first that can send a
 * sentence back.
 *
 * What is reused. The sentences of a draft are the library check's (`sentencesOfScrollV3`), and what became of each sentence is `LibrarySentenceResult`.
 * What is its own: which sentences claim nothing and are not asked about (`withClaimFree`, `domain/support-claim-free.ts`), the checker's instructions,
 * reply and judgement (`support-repair-check.ts`, version `support-repair-check.v2`, D-484a), the repair request and what a take does with the result.
 * Pure; the model steps are in `support-repair-step.ts`.
 */

/** The version of the writer's role for the support repair: the writer's own instructions with the repair's added. Different from the writer's, because the contract is. */
export const SUPPORT_REPAIR_WRITER_VERSION = 'scroll-writer-v3s.v1';

/** The checkers a world may choose: MiniMax's library check role (the default), or a Sonnet role of its own with its own small cap (D-484). */
export const SUPPORT_CHECKERS = ['minimax', 'anthropic'] as const;
export type SupportChecker = (typeof SUPPORT_CHECKERS)[number];

/** The role id each checker's requests are counted under, for its own daily cap and failure brake. MiniMax's is the library support check's. */
export const SUPPORT_CHECKER_ROLE_IDS: Readonly<Record<SupportChecker, string>> = {
  minimax: LIBRARY_SUPPORT_ROLE_ID,
  anthropic: `${LIBRARY_SUPPORT_ROLE_ID}.anthropic`,
};

/**
 * The most sentences a repair is asked about, and the most `unsupported` ones a draft may have and still be repaired. A draft with more has not kept to
 * its passages, and the request that quoted them would not fit a context item: the take is rejected (`support_unsupported`). Sentences the checker's
 * verdict could not be used for (`unclear`) are never sent back and never reject (D-484a).
 */
export const SUPPORT_REPAIR_MAX_SENTENCES = 30;

/** The most flagged sentences a receipt keeps with their words, and the most characters of each. The job's outcomes are private to the operator, and a take that is rejected stores no draft. */
export const RECEIPT_MAX_SENTENCES = 12;
export const RECEIPT_SENTENCE_CHARS = 240;

/** The most characters of the passages a repair request quotes in one context item (the harness holds an item to 32,768). */
const PASSAGE_ITEM_CHARS = 30_000;

type Compiled = Extract<CompileOutcome, { kind: 'compiled' }>;

/** A draft's sentences with the passages they rest on, or why they cannot be listed (a draft that cannot be checked is not held back for it). */
export type DraftSentences =
  | {
      readonly kind: 'sentences';
      readonly sentences: readonly LibrarySentence[];
      readonly evidence: LibraryEvidence;
      /** Each passage as the check names it (`e1`…, in the provenance's order) and the claim it is, so a handle can be put back into the writer's. */
      readonly claimOfHandle: ReadonlyMap<string, string>;
    }
  | { readonly kind: 'refused'; readonly code: string };

/**
 * The sentences with the ones that claim nothing marked (`claimFree`): a title, the dek, a heading, an aside's title, the words code writes for a picture, a
 * picture's own title and caption, and a signpost that only points (`claimFreeGround`). They are not asked about; each stays in the list, so the numbers
 * and the receipts count every sentence a reader reads.
 */
export function withClaimFree(
  document: ScrollDocumentV3,
  sentences: readonly LibrarySentence[],
): readonly LibrarySentence[] {
  const own = new Map(document.pictures.map((picture) => [picture.id, pictureOwnWords(picture)]));
  return sentences.map((sentence) => {
    const claimFree = claimFreeGround(sentence, own.get(sentence.part));
    return claimFree === undefined ? sentence : { ...sentence, claimFree };
  });
}

/**
 * The sentences of a compiled draft, in reading order, each with the passages its own part cites: the library check's list for a document v3
 * (`sentencesOfScrollV3`), the ones that claim nothing marked (`withClaimFree`). A draft the check cannot read (a document or provenance that does not
 * parse, a part that cites nothing) is not checked and is reported with a code, never silently passed.
 */
export function sentencesOfDraft(compiled: Compiled): DraftSentences {
  const document = parseDocumentV3(compiled.document);
  const provenance = ScrollProvenanceV3.safeParse(compiled.provenance);
  if (document.kind !== 'valid' || !provenance.success) return { kind: 'refused', code: 'draft_unreadable' };
  const evidence = libraryEvidenceOf(provenance.data);
  const listed = sentencesOfScrollV3(document.document, evidence);
  if (listed.kind === 'refused') return { kind: 'refused', code: listed.code };
  return {
    kind: 'sentences',
    sentences: withClaimFree(document.document, listed.sentences),
    evidence,
    claimOfHandle: new Map(provenance.data.claims.map((claim, index) => [`e${String(index + 1)}`, claim.claimId])),
  };
}

/** What a sentence is, for a draft's repair: where it was read and the passages it cites, so a sentence of the repaired draft can be matched with the first draft's. */
export const sentenceKey = (sentence: Pick<SentenceUnderCheck, 'text' | 'cites'>): string =>
  `${[...sentence.cites].sort().join(',')}|${sentence.text}`;

/**
 * The sentences of the repaired draft that must be checked again: every one that is not, word for word and with the same citations, a sentence of the
 * first draft that was supported or stated no fact. A sentence the first check flagged and the writer left as it was is checked again (it is either still
 * unsupported, or the second look disagrees); a sentence that is new, changed or newly cited is checked for the first time. The rest keep what they were
 * given, so the second check is as long as the repair and not as long as the Scroll.
 */
export function sentencesToRecheck(
  repaired: readonly LibrarySentence[],
  first: readonly LibrarySentence[],
  firstResults: readonly LibrarySentenceResult[],
): readonly LibrarySentence[] {
  const outcomeOf = new Map(firstResults.map((result) => [result.n, result.outcome]));
  const settled = new Set(
    first
      .filter((sentence) => {
        const outcome = outcomeOf.get(sentence.number);
        return outcome === 'supported' || outcome === 'no_claim';
      })
      .map(sentenceKey),
  );
  return repaired.filter((sentence) => !settled.has(sentenceKey(sentence)));
}

/** The sentences a check sends back to the writer: the ones the checker found unsupported. A sentence the verdict of which could not be used (`unclear`) is counted and shown, never sent back (D-484a). */
export const flaggedOf = (results: readonly LibrarySentenceResult[]): readonly LibrarySentenceResult[] =>
  results.filter((result) => result.outcome === 'unsupported');

/** Where a part of the compiled draft stands in the writer's own reply, so the repair can say "items[7]" in the words the writer knows. */
interface PartPlace {
  readonly path: string;
  readonly name: string;
}

/**
 * The places of the parts of a draft in the reply the writer wrote: the code gives every section, beat, aside and picture its id in the order of the
 * reply (`s1`, `b1`, `a1`, `p1`), so the nth beat is the nth paragraph or quotation of `items`. The title, the dek and the takeaway have places of their own.
 */
export function placesOf(authored: WrittenScrollV3): ReadonlyMap<string, PartPlace> {
  const places = new Map<string, PartPlace>([
    ['title', { path: 'title', name: 'the title' }],
    ['dek', { path: 'dek', name: 'the dek' }],
    ['takeaway', { path: 'takeaway', name: 'the takeaway' }],
  ]);
  let sections = 0;
  let beats = 0;
  let asides = 0;
  authored.items.forEach((item, index) => {
    const path = `items[${String(index)}]`;
    if (item.type === 'section')
      places.set(`s${String((sections += 1))}`, { path, name: `the title of section ${String(sections)}` });
    else if (item.type === 'aside') places.set(`a${String((asides += 1))}`, { path, name: `aside ${String(asides)}` });
    else places.set(`b${String((beats += 1))}`, { path, name: `paragraph ${String(beats)}` });
  });
  authored.pictures.forEach((_, index) => {
    places.set(`p${String(index + 1)}`, {
      path: `pictures[${String(index)}]`,
      name: `picture ${String(index + 1)} (read aloud as its words)`,
    });
  });
  return places;
}

/** What the check says about a flagged sentence, in words that are code's: the kind's fixed hint, or that nothing showed a passage states it. */
function hintOf(result: LibrarySentenceResult): string {
  return result.outcome === 'unsupported' && result.kind !== undefined
    ? UNSUPPORTED_HINTS[result.kind]
    : 'The checker found no words in a cited passage that state this sentence.';
}

/** The words of a field of a flagged sentence, as the writer knows them: a paragraph's own words, or its plainer "simple" words. */
function fieldName(result: LibrarySentenceResult): string {
  const named: Partial<Record<LibrarySentenceResult['field'], string>> = {
    simple: ' (its "simple" words)',
    'aside-title': ' (its title)',
    'aside-text': ' (its text)',
    point: ' (a label, note, cell or caption of the picture)',
    line: ' (the quotation)',
  };
  return named[result.field] ?? '';
}

/**
 * The context the repair adds to the writer's own (the brief and every offered passage, unchanged): what is wrong, the passages the flagged
 * sentences cite, and the draft they refer to. Every handle is the writer's own (`e12`), put back from the check's numbering. The checker's
 * note is model prose and kept as a note; the instruction to the writer is the fixed hint of the kind.
 */
export function supportRepairItems(
  flagged: readonly LibrarySentenceResult[],
  sentences: readonly LibrarySentence[],
  places: ReadonlyMap<string, PartPlace>,
  writerHandleOf: ReadonlyMap<string, string>,
  passageText: ReadonlyMap<string, string>,
  previousDraft: unknown,
): readonly ContextItem[] {
  const citesOf = new Map(sentences.map((sentence) => [sentence.number, sentence.cites]));
  const writerHandles = (handles: readonly string[]): readonly string[] =>
    handles.map((handle) => writerHandleOf.get(handle) ?? handle);
  const lines = flagged.map((result, index) => {
    const place = places.get(result.part);
    const cites = writerHandles(citesOf.get(result.n) ?? []);
    const note = result.outcome === 'unsupported' && result.problem !== undefined ? ` Note: ${result.problem}` : '';
    return [
      `${String(index + 1)}. ${place === undefined ? result.part : `${place.name} at ${place.path}`}${fieldName(result)}: "${result.text}"`,
      `   It cites ${cites.length === 0 ? 'nothing' : cites.join(', ')}. ${hintOf(result)}${note}`,
    ].join('\n');
  });
  const shown = [...new Set(flagged.flatMap((result) => writerHandles(citesOf.get(result.n) ?? [])))];
  const passageLines = shown.map((handle) => `[${handle}] ${passageText.get(handle) ?? ''}`);
  const passageItems: ContextItem[] = [];
  let current: string[] = [];
  let size = 0;
  for (const line of passageLines) {
    if (size + line.length + 1 > PASSAGE_ITEM_CHARS && current.length > 0) {
      passageItems.push(passageItem(passageItems.length, current));
      current = [];
      size = 0;
    }
    current.push(line);
    size += line.length + 1;
  }
  passageItems.push(passageItem(passageItems.length, current));
  return [
    { ref: 'support:problems', kind: 'support_problems', text: lines.join('\n') },
    ...passageItems,
    { ref: 'support:previous-draft', kind: 'previous_draft', text: JSON.stringify(previousDraft) },
  ];
}

const passageItem = (index: number, lines: readonly string[]): ContextItem => ({
  ref: index === 0 ? 'support:passages' : `support:passages-${String(index + 1)}`,
  kind: 'flagged_passages',
  text: lines.join('\n'),
});

/** What the repair asks of the writer, added to the writer's own instructions: cut the sentence or say it from a passage; keep every other part word for word. */
const SUPPORT_REPAIR_ASK = [
  'SUPPORT REPAIR. A careful reader checked every sentence of your previous draft against the passages it cites, and found sentences that those passages do not state. The context has more items, all data: "support-problems" lists each such sentence, where it stands in your reply (items[7] is the eighth item of "items", counted from 0) and the passages it cites; "flagged-passages" holds those passages in full; "previous-draft" is the complete reply you wrote.',
  'Return the complete corrected reply in the same shape. For each listed sentence, cut it (with the words that only led into it), or rewrite it in your own words so that it says only what a passage it cites states. Never mend a sentence by adding a citation to a passage that does not say it, and never replace it with another sentence that adds a fact. A paragraph whose "simple" words restate a sentence you cut needs its "simple" changed to match. Keep every other item, picture and sentence exactly as it was, word for word. All the other rules above still hold, among them the counts and lengths: a cut must leave the Scroll long enough.',
].join('\n');

/**
 * The writer's role for the support repair: the arm's own role (its id, its daily cap, its instructions, its schema and its repair of a reply the
 * compile refuses) under a version of its own and with the repair's request added. It has no second repair for copies: the repair run is bound by two
 * requests (`REQUEST_BOUND_V3_SUPPORT_REPAIR`).
 */
export function supportRepairWriterRole<T>(writer: ReasoningRole<T>): ReasoningRole<T> {
  const { secondRepairOnlyFor: _secondRepair, ...rest } = writer;
  return {
    ...rest,
    version: SUPPORT_REPAIR_WRITER_VERSION,
    instructions: `${writer.instructions}\n\n${SUPPORT_REPAIR_ASK}`,
  };
}

/** The receipt's copy of a flagged sentence: where it stands, what became of it and its words, clipped. Model words, kept for the operator who reads the take. */
function receiptSentence(result: LibrarySentenceResult) {
  return {
    n: result.n,
    part: result.part,
    outcome: result.outcome as 'unsupported' | 'unclear',
    ...(result.kind === undefined ? {} : { kind: result.kind }),
    ...(result.code === undefined ? {} : { code: result.code }),
    text:
      result.text.length > RECEIPT_SENTENCE_CHARS
        ? `${result.text.slice(0, RECEIPT_SENTENCE_CHARS - 1)}…`
        : result.text,
  };
}

/**
 * The receipt of one check of a draft: how many sentences were read, in how many requests' worth of batches, what was flagged and by which
 * checker. `flagged` holds the sentences' words (at most `RECEIPT_MAX_SENTENCES`), because a rejected take stores no draft and the operator
 * could not otherwise see what it was rejected for; the counts are always complete.
 */
export function supportReceipt(input: {
  readonly draft: 1 | 2;
  readonly checker: SupportChecker;
  readonly results: readonly LibrarySentenceResult[];
  readonly rechecked: number;
  readonly batches: number;
  readonly repaired?: boolean;
}): RoleReceipt {
  const flagged = flaggedOf(input.results);
  return {
    role: 'support_check',
    kind: 'checked',
    draft: input.draft,
    checker: input.checker,
    checkVersion: SUPPORT_REPAIR_CHECK_VERSION,
    sentences: input.rechecked,
    batches: input.batches,
    unsupported: input.results
      .filter((result) => result.outcome === 'unsupported')
      .map((result) => ({
        number: result.n,
        kind: result.kind ?? 'not_stated',
        ...(result.code === undefined ? {} : { code: result.code }),
      })),
    unclear: input.results.filter((result) => result.outcome === 'unclear').length,
    claimFree: input.results.filter(
      (result) => result.outcome === 'no_claim' && (result.ground === 'structure' || result.ground === 'signpost'),
    ).length,
    ...(flagged.length === 0 ? {} : { flagged: flagged.slice(0, RECEIPT_MAX_SENTENCES).map(receiptSentence) }),
  };
}

/** The receipt of a check that gave nothing usable: the code says why and never holds provider text. The draft is held unchecked, as before the support repair. */
export const uncheckedReceipt = (draft: 1 | 2, checker: SupportChecker, code: string, batches = 0): RoleReceipt => ({
  role: 'support_check',
  kind: 'unchecked',
  draft,
  checker,
  checkVersion: SUPPORT_REPAIR_CHECK_VERSION,
  code,
  batches,
});
