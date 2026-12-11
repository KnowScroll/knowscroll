import { describe, expect, it } from 'vitest';
import { ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import { LIBRARY_CHECK_RULES, type LibrarySentence, type LibrarySentenceResult } from '../domain/library-support.js';
import { RECIPES } from '../domain/library/index.js';
import { evidencePassages } from './evidence.js';
import { LIBRARY_SUPPORT_ROLE_ID } from './library-support.js';
import { fixtureResearchPageV2 } from './orrin.fixture.js';
import { spikePlanV3 } from './spike-v3/plans.js';
import { storedScrollV3 } from './stored-v3.js';
import { cleanDraft, UNCITED, withSentence } from './support-repair.fixture.js';
import {
  flaggedOf,
  placesOf,
  RECEIPT_MAX_SENTENCES,
  RECEIPT_SENTENCE_CHARS,
  rejectingOf,
  sentenceKey,
  sentencesOfDraft,
  sentencesToRecheck,
  SUPPORT_CHECKER_ROLE_IDS,
  SUPPORT_REPAIR_CHECK_VERSION,
  SUPPORT_REPAIR_INSTRUCTIONS,
  SUPPORT_REPAIR_RULES,
  SUPPORT_REPAIR_WRITER_VERSION,
  supportReceipt,
  supportRepairCheckRole,
  supportRepairItems,
  supportRepairWriterRole,
  uncheckedReceipt,
} from './support-repair.js';
import { writerContextV3, writerRoleV3One } from './writer-v3.js';

const passages = evidencePassages([fixtureResearchPageV2]);
const context = writerContextV3(RECIPES.seasons, 1, spikePlanV3('seasons'), passages, [fixtureResearchPageV2]);
const production = {
  runId: '00000000-0000-4000-8000-000000000001',
  attemptIds: ['00000000-0000-4000-8000-000000000002'],
  model: 'MiniMax-M3.1-Flash',
};
const compiledOf = (draft = cleanDraft()) => {
  const compiled = storedScrollV3(draft, context, production);
  if (compiled.kind !== 'compiled') throw new Error(`CI expected a compile, got ${JSON.stringify(compiled)}`);
  return compiled;
};

const result = (n: number, overrides: Partial<LibrarySentenceResult>): LibrarySentenceResult => ({
  n,
  part: 'b1',
  field: 'paragraph',
  text: `Sentence ${String(n)} of a labelled CI fixture.`,
  outcome: 'supported',
  ...overrides,
});

describe('the checker of the writer stage (D-484)', () => {
  it('keeps the library check’s rules: a connecting sentence that shares nothing with its passages is never "no fact" on that ground', () => {
    expect(SUPPORT_REPAIR_RULES).toBe(LIBRARY_CHECK_RULES);
    expect(SUPPORT_REPAIR_RULES.noClaimUnshared).toBe(false);
    expect(SUPPORT_REPAIR_RULES.ownPassagesOnly).toBe(true);
  });

  it('says in its instructions that a true but uncited connecting sentence is unsupported, and names what a fluent writer adds', () => {
    // The ask check's judgement is the base, and what this check adds comes last.
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('"unsupported": the sentence gives a fact');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('A DRAFT IS BEING READ BEFORE ANYONE ELSE SEES IT');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain(
      'true, or plainly likely, but that no cited passage states is "unsupported"',
    );
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('A sentence that only connects two ideas is judged by what it says');
    for (const word of ['definition', 'frequency', '"often"', 'advice', '"goes_beyond"'])
      expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain(word);
    // The worked examples are invented and share no subject with a library Scroll.
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('Passage: "Some ferries run in fog."');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).not.toContain('Orrin');
    // Its introduction names a draft and its parts, not an ask order's answer.
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('draft Scroll');
  });

  it('is a role of the world’s checker: MiniMax’s library check role, or a Sonnet role of its own with its own cap', () => {
    const sentences = [{ number: 1, text: 'A sentence of a labelled CI fixture.', cites: ['e1'] }];
    const minimax = supportRepairCheckRole(sentences, [{ handle: 'e1', text: 'A passage.' }], {
      roleId: SUPPORT_CHECKER_ROLE_IDS.minimax,
    });
    expect([minimax.id, minimax.version]).toEqual([LIBRARY_SUPPORT_ROLE_ID, SUPPORT_REPAIR_CHECK_VERSION]);
    expect(minimax).not.toHaveProperty('budget');
    expect(minimax).not.toHaveProperty('budgetClass');
    const sonnet = supportRepairCheckRole(sentences, [{ handle: 'e1', text: 'A passage.' }], {
      roleId: SUPPORT_CHECKER_ROLE_IDS.anthropic,
      budget: { requestsPerDay: 120, tokensPerDay: 1_200_000 },
    });
    expect(sonnet.id).toBe('content.library-support-check.anthropic');
    expect(sonnet.budget).toEqual({ requestsPerDay: 120, tokensPerDay: 1_200_000 });
    expect(sonnet.instructions).toBe(minimax.instructions);
    expect(SUPPORT_REPAIR_CHECK_VERSION.length).toBeLessThanOrEqual(32);
  });

  it('judges each verdict by the library’s code rules: a quote that is in no cited passage sets the verdict aside', () => {
    const sentences = [{ number: 1, text: 'Nothing needs to be broken at either end.', cites: ['e1'] }];
    const role = supportRepairCheckRole(sentences, [{ handle: 'e1', text: 'Orrin’s axis leans by 31 degrees.' }], {
      roleId: SUPPORT_CHECKER_ROLE_IDS.minimax,
    });
    const answer = role.outputSchema.parse({
      sentences: [{ n: 1, verdict: 'supported', quote: 'nothing needs to break at either end' }],
    });
    expect(answer.sentences).toMatchObject([
      { number: 1, verdict: 'unsupported', code: 'quote_not_in_cited_passages' },
    ]);
    // A reply that skips a sentence is refused whole, for the harness's one repair.
    expect(() => role.outputSchema.parse({ sentences: [] })).toThrow();
  });
});

describe('the sentences of a draft', () => {
  it('are the library check’s for a document v3, numbered in reading order, each with the passages its own part cites', () => {
    const listed = sentencesOfDraft(compiledOf());
    if (listed.kind !== 'sentences') throw new Error('CI expected sentences');
    expect(listed.sentences).toHaveLength(61);
    expect(listed.sentences.map((sentence) => sentence.number)).toEqual(Array.from({ length: 61 }, (_, i) => i + 1));
    expect(listed.sentences[0]).toMatchObject({ part: 'title', cites: listed.evidence.cited, label: true });
    // The check names its passages in the order of the provenance and says which claim each is, so a handle can be put back into the writer's.
    expect(listed.claimOfHandle.get('e1')).toBe(ScrollProvenanceV3.parse(compiledOf().provenance).claims[0]?.claimId);
    expect(listed.evidence.passages.map((passage) => passage.text)).toContain(passages[0]!.text);
  });

  it('are not listed for a draft the check cannot read, with a code, and nothing is passed in silence', () => {
    const compiled = compiledOf();
    expect(sentencesOfDraft({ ...compiled, document: { schemaVersion: 'nope' } })).toEqual({
      kind: 'refused',
      code: 'draft_unreadable',
    });
    expect(sentencesOfDraft({ ...compiled, provenance: {} })).toEqual({ kind: 'refused', code: 'draft_unreadable' });
  });
});

describe('what the second check reads', () => {
  const first: readonly LibrarySentence[] = [
    { number: 1, part: 'b1', field: 'paragraph', text: 'One.', cites: ['e1'] },
    { number: 2, part: 'b1', field: 'paragraph', text: 'Two.', cites: ['e1'] },
    { number: 3, part: 'b2', field: 'paragraph', text: 'Three.', cites: ['e2'] },
    { number: 4, part: 'b2', field: 'paragraph', text: 'Four.', cites: ['e2'] },
  ];
  const results = [
    result(1, { outcome: 'supported' }),
    result(2, { outcome: 'unsupported' }),
    result(3, { outcome: 'no_claim' }),
    result(4, { outcome: 'unclear' }),
  ];

  it('is every sentence that is not, word for word and with the same citations, one the first check settled', () => {
    const repaired: readonly LibrarySentence[] = [
      { number: 1, part: 'b1', field: 'paragraph', text: 'One.', cites: ['e1'] },
      // Two was flagged and the writer left it: it is read again.
      { number: 2, part: 'b1', field: 'paragraph', text: 'Two.', cites: ['e1'] },
      // Three moved to another beat after a cut: its words and passages are what matter, not its number.
      { number: 3, part: 'b9', field: 'simple', text: 'Three.', cites: ['e2'] },
      // Four, unclear before, is read again. Five is new; Six is One again, cited to another passage.
      { number: 4, part: 'b2', field: 'paragraph', text: 'Four.', cites: ['e2'] },
      { number: 5, part: 'b2', field: 'paragraph', text: 'Five.', cites: ['e2'] },
      { number: 6, part: 'b3', field: 'paragraph', text: 'One.', cites: ['e3'] },
    ];
    expect(sentencesToRecheck(repaired, first, results).map((sentence) => sentence.number)).toEqual([2, 4, 5, 6]);
  });

  it('is nothing at all when the repair only cut sentences', () => {
    expect(sentencesToRecheck([first[0]!, first[2]!], first, results)).toEqual([]);
    expect(sentenceKey({ text: 'A.', cites: ['e2', 'e1'] })).toBe(sentenceKey({ text: 'A.', cites: ['e1', 'e2'] }));
  });
});

describe('what a repair is told', () => {
  const draft = withSentence(cleanDraft(), 5, UNCITED);
  const listed = sentencesOfDraft(compiledOf(draft));
  if (listed.kind !== 'sentences') throw new Error('CI expected sentences');
  const target = listed.sentences.find((sentence) => sentence.text === UNCITED)!;
  const flagged: LibrarySentenceResult[] = [
    result(target.number, {
      part: target.part,
      text: UNCITED,
      outcome: 'unsupported',
      kind: 'not_stated',
      problem: 'No passage says that nothing needs to be broken.',
    }),
    result(target.number + 1, {
      part: 'p2',
      field: 'point',
      text: 'Standing out: A cell.',
      outcome: 'unclear',
      code: 'quote_not_about_sentence',
    }),
  ];
  const writerHandleOf = new Map([['e1', 'e12']]);
  const texts = new Map([['e12', 'A passage of a labelled CI fixture, in full.']]);

  it('puts each sentence where the writer knows it: the item of its reply, in its own words, with the passages it cites under the writer’s handles', () => {
    const items = supportRepairItems(
      flagged,
      [...listed.sentences, { ...target, number: target.number + 1, part: 'p2', cites: ['e1'] }],
      placesOf(draft),
      writerHandleOf,
      texts,
      draft,
    );
    expect(items.map((item) => [item.ref, item.kind])).toEqual([
      ['support:problems', 'support_problems'],
      ['support:passages', 'flagged_passages'],
      ['support:previous-draft', 'previous_draft'],
    ]);
    const [problems, passagesItem, previous] = items as [(typeof items)[0], (typeof items)[0], (typeof items)[0]];
    expect(problems.text).toContain(`1. paragraph 4 at items[5]: "${UNCITED}"`);
    expect(problems.text).toContain('It cites e12.');
    // The fixed hint of the kind is code's; the checker's note is a note.
    expect(problems.text).toContain(
      'No passage you cite states this. Remove the sentence, or say only what a cited passage states.',
    );
    expect(problems.text).toContain('Note: No passage says that nothing needs to be broken.');
    // An unclear sentence says only that nothing showed a passage states it, and has no note.
    expect(problems.text).toContain(
      '2. picture 2 (read aloud as its words) at pictures[1] (a label, note, cell or caption of the picture): "Standing out: A cell."',
    );
    expect(problems.text).toContain('The checker found no words in a cited passage that state this sentence.');
    expect(problems.text.match(/Note:/gu)).toHaveLength(1);
    // The passages are quoted in full, once each.
    expect(passagesItem.text).toBe('[e12] A passage of a labelled CI fixture, in full.');
    expect(JSON.parse(previous.text)).toEqual(JSON.parse(JSON.stringify(draft)));
  });

  it('splits the passages into items that fit the harness’s limit, never in the middle of a passage', () => {
    const many = new Map(
      Array.from({ length: 6 }, (_, index) => [`e${String(index + 1)}`, `${'x'.repeat(9_000)}${String(index)}`]),
    );
    const sentences: LibrarySentence[] = Array.from({ length: 6 }, (_, index) => ({
      number: index + 1,
      part: 'b1',
      field: 'paragraph',
      text: `Sentence ${String(index + 1)}.`,
      cites: [`e${String(index + 1)}`],
    }));
    const items = supportRepairItems(
      sentences.map((sentence) =>
        result(sentence.number, { outcome: 'unsupported', kind: 'not_stated', problem: 'A note of a fixture.' }),
      ),
      sentences,
      placesOf(draft),
      new Map(),
      many,
      draft,
    );
    const passageItems = items.filter((item) => item.kind === 'flagged_passages');
    expect(passageItems.map((item) => item.ref)).toEqual(['support:passages', 'support:passages-2']);
    for (const item of passageItems) expect(item.text.length).toBeLessThanOrEqual(30_000);
    expect(passageItems.flatMap((item) => item.text.split('\n'))).toHaveLength(6);
  });

  it('finds the item of a part in the writer’s reply by the order of the document’s ids', () => {
    const places = placesOf(draft);
    expect(places.get('title')?.path).toBe('title');
    expect(places.get('s1')).toEqual({ path: 'items[0]', name: 'the title of section 1' });
    expect(places.get('b1')).toEqual({ path: 'items[1]', name: 'paragraph 1' });
    expect(places.get('b4')).toEqual({ path: 'items[5]', name: 'paragraph 4' });
    expect(places.get('a1')?.path).toBe('items[9]');
    expect(places.get('p2')?.path).toBe('pictures[1]');
    expect(places.get('takeaway')?.path).toBe('takeaway');
  });

  it('is the arm’s own writer role with the repair’s request added, one repair of a refused reply, and no second repair for copies', () => {
    const writer = writerRoleV3One(context, {
      roleId: 'content.scroll-writer.anthropic',
      budget: { requestsPerDay: 150, tokensPerDay: 3_000_000 },
    });
    expect(writer.secondRepairOnlyFor).toBeDefined();
    const repair = supportRepairWriterRole(writer);
    expect(repair.id).toBe('content.scroll-writer.anthropic');
    expect(repair.budget).toEqual(writer.budget);
    expect(repair.version).toBe(SUPPORT_REPAIR_WRITER_VERSION);
    expect(repair.version).not.toBe(writer.version);
    expect(repair.version.length).toBeLessThanOrEqual(32);
    expect(repair).not.toHaveProperty('secondRepairOnlyFor');
    expect(repair.repairWithPreviousAnswer).toBe(true);
    expect(repair.outputSchema).toBe(writer.outputSchema);
    expect(repair.instructions.startsWith(writer.instructions)).toBe(true);
    const added = repair.instructions.slice(writer.instructions.length);
    expect(added).toContain('SUPPORT REPAIR.');
    expect(added).toContain('"support-problems"');
    expect(added).toContain('Never mend a sentence by adding a citation to a passage that does not say it');
    expect(added).toContain('Keep every other item, picture and sentence exactly as it was, word for word.');
    // The original role is untouched.
    expect(writer.instructions).not.toContain('SUPPORT REPAIR.');
  });

  it('carries the SUPPORT rule of the writer’s own instructions, which both writer arms share', () => {
    const writer = writerRoleV3One(context);
    expect(writer.instructions).toContain(
      'SUPPORT. Every sentence is checked alone against the passages its own paragraph cites',
    );
    expect(writer.instructions).toContain('let a connecting sentence add no fact');
    expect(writer.instructions).toContain('where a passage says "sometimes", never write "often"');
    expect(writer.instructions).toContain('never cite a passage that does not say it');
  });
});

describe('the receipt of a check', () => {
  const many = Array.from({ length: 14 }, (_, index) =>
    result(index + 1, {
      outcome: 'unsupported',
      kind: 'goes_beyond',
      problem: 'A note.',
      text: `${'W'.repeat(300)} ${String(index)}`,
    }),
  );

  it('counts every flagged sentence and keeps the words of a dozen, clipped, because a rejected take stores no draft', () => {
    const receipt = supportReceipt({
      draft: 1,
      checker: 'minimax',
      results: [...many, result(15, { outcome: 'unclear', code: 'quote_too_short' })],
      rechecked: 15,
      batches: 1,
    });
    expect(receipt).toMatchObject({
      role: 'support_check',
      kind: 'checked',
      draft: 1,
      checker: 'minimax',
      sentences: 15,
      batches: 1,
      unclear: 1,
    });
    expect(receipt.unsupported).toHaveLength(14);
    expect(receipt.unsupported?.[0]).toEqual({ number: 1, kind: 'goes_beyond' });
    expect(receipt.flagged).toHaveLength(RECEIPT_MAX_SENTENCES);
    expect(receipt.flagged?.[0]?.text.length).toBe(RECEIPT_SENTENCE_CHARS);
    expect(receipt.flagged?.[0]?.text.endsWith('…')).toBe(true);
    // The checker's note is not kept: the receipt holds the kind and the words.
    expect(JSON.stringify(receipt)).not.toContain('A note.');
  });

  it('keeps no sentence for a check that found nothing, and says why for one that gave nothing', () => {
    expect(
      supportReceipt({ draft: 2, checker: 'anthropic', results: [result(1, {})], rechecked: 1, batches: 1 }),
    ).not.toHaveProperty('flagged');
    expect(uncheckedReceipt(1, 'minimax', 'support_check_invalid_output', 2)).toEqual({
      role: 'support_check',
      kind: 'unchecked',
      draft: 1,
      checker: 'minimax',
      code: 'support_check_invalid_output',
      batches: 2,
    });
  });

  it('flags unsupported and unclear sentences for the repair, and rejects the take only for the unsupported', () => {
    const results = [
      result(1, {}),
      result(2, { outcome: 'unsupported' }),
      result(3, { outcome: 'unclear' }),
      result(4, { outcome: 'no_claim' }),
    ];
    expect(flaggedOf(results).map((entry) => entry.n)).toEqual([2, 3]);
    expect(rejectingOf(results).map((entry) => entry.n)).toEqual([2]);
  });
});
