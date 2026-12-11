import { describe, expect, it } from 'vitest';
import { LIBRARY_SUPPORT_ROLE_ID } from './library-support.js';
import {
  SUPPORT_REPAIR_CHECK_VERSION,
  SUPPORT_REPAIR_INSTRUCTIONS,
  judgeRepairVerdicts,
  supportRepairCheckRole,
  supportRepairSchema,
  type RepairVerdict,
} from './support-repair-check.js';
import { SUPPORT_CHECKER_ROLE_IDS } from './support-repair.js';
import { LIBRARY_SUPPORT_V3_CHECK_VERSION } from './library-support-v3.js';

/** Labelled CI fixtures: invented sentences and passages, never provider output. The checker's answers are written by the test. */

const passages = [
  { handle: 'e1', text: 'Precision is the fraction of relevant instances among the retrieved instances.' },
  { handle: 'e2', text: 'Some ferries run in fog. Others stay in port.' },
];
const sentence = (number: number, text: string, cites: readonly string[] = ['e1']) => ({ number, text, cites });
const texts = new Map(passages.map((passage) => [passage.handle, passage.text]));

describe('the checker of the writer stage (support-repair-check.v2, D-484a)', () => {
  it('has a version of its own, so a stored result never mixes with the first check’s or the library check’s', () => {
    expect(SUPPORT_REPAIR_CHECK_VERSION).toBe('support-repair-check.v2');
    expect(SUPPORT_REPAIR_CHECK_VERSION).not.toBe('support-repair-check.v1');
    expect(SUPPORT_REPAIR_CHECK_VERSION).not.toBe(LIBRARY_SUPPORT_V3_CHECK_VERSION);
    expect(SUPPORT_REPAIR_CHECK_VERSION.length).toBeLessThanOrEqual(32);
  });

  it('is told to judge by meaning as a careful reader would, and what counts as supported', () => {
    const text = SUPPORT_REPAIR_INSTRUCTIONS;
    expect(text).toContain('by what each sentence MEANS and not by the words it shares with a passage');
    for (const accepted of [
      'the same thing in other words',
      'a definition or description the passage gives, put in plain words',
      'simple arithmetic on cited numbers',
      'two statements the passages make apart, put together',
      'Wording, style, length and simplicity are never a reason to flag',
    ])
      expect(text).toContain(accepted);
    // The quote need not share the sentence's words: the key-word rule of the ask check is gone.
    expect(text).toContain('The quote need not share the sentence’s words');
    expect(text).not.toContain('key words');
    expect(text).toContain('"passage"');
  });

  it('is told what is unsupported: what the sentence adds, a frequency, advice, a definition no passage gives, and that true is not enough', () => {
    const text = SUPPORT_REPAIR_INSTRUCTIONS;
    expect(text).toContain('"unsupported": you can say what the sentence adds');
    for (const added of [
      '"often" for "sometimes"',
      'a definition of a term the passages use without defining it',
      'advice',
      'a cause or a reason',
      'True, likely and well known are not enough',
      'a sentence that only connects two ideas is judged by what it says, not by its job',
    ])
      expect(text).toContain(added);
    expect(text).toContain('if you cannot, it is supported');
  });

  it('keeps no_claim for what code did not catch, and never offers "unclear": that is code’s word for a verdict it cannot use', () => {
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('"no_claim": the sentence says nothing about the subject');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).not.toContain('"unclear"');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('Code has already set aside what claims nothing');
    // A sentence about the Scroll itself (its scope, its limits) says nothing about the subject.
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain(
      'a sentence about the Scroll itself, what it covers, leaves out or does not say',
    );
  });

  it('has worked examples that are invented and share no subject with a library Scroll', () => {
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('Passage e5: "Some ferries run in fog."');
    expect(SUPPORT_REPAIR_INSTRUCTIONS).toContain('simple arithmetic on cited numbers');
    for (const word of ['Orrin', 'dogs', 'precision', 'Precision'])
      expect(SUPPORT_REPAIR_INSTRUCTIONS).not.toContain(word);
  });

  it('is a role of the world’s checker: MiniMax’s library check role, or a Sonnet role of its own with its own cap', () => {
    const asked = [sentence(1, 'A sentence of a labelled CI fixture.')];
    const minimax = supportRepairCheckRole(asked, passages, { roleId: SUPPORT_CHECKER_ROLE_IDS.minimax });
    expect([minimax.id, minimax.version]).toEqual([LIBRARY_SUPPORT_ROLE_ID, SUPPORT_REPAIR_CHECK_VERSION]);
    expect(minimax).not.toHaveProperty('budget');
    expect(minimax).not.toHaveProperty('budgetClass');
    const sonnet = supportRepairCheckRole(asked, passages, {
      roleId: SUPPORT_CHECKER_ROLE_IDS.anthropic,
      budget: { requestsPerDay: 120, tokensPerDay: 1_200_000 },
    });
    expect(sonnet.id).toBe('content.library-support-check.anthropic');
    expect(sonnet.budget).toEqual({ requestsPerDay: 120, tokensPerDay: 1_200_000 });
    expect(sonnet.instructions).toBe(minimax.instructions);
    expect(minimax.minContextItems).toBe(2);
  });
});

describe('what code does with a verdict (no key-word rule)', () => {
  const judge = (
    verdicts: readonly RepairVerdict[],
    asked = verdicts.map((v) => sentence(v.number, `Sentence ${'ABCDEFGH'[v.number]!} of a labelled CI fixture.`)),
  ) => judgeRepairVerdicts(verdicts, asked, texts);

  it('accepts a supported verdict whose passage the sentence cites and whose words are in it, whatever words the sentence shares with them', () => {
    // "It tells you how much you can trust a pick." shares no key word with the quote, and v1 set such a verdict aside (quote_not_about_sentence).
    const [result] = judgeRepairVerdicts(
      [
        {
          number: 1,
          verdict: 'supported',
          passage: 'e1',
          quote: 'the fraction of relevant instances among the retrieved',
        },
      ],
      [sentence(1, 'It tells you how much you can trust a pick.')],
      texts,
    );
    expect(result).toEqual({
      number: 1,
      outcome: 'supported',
      quote: 'the fraction of relevant instances among the retrieved',
    });
  });

  it('sets a verdict aside as unclear, with the rule it broke, when its words are not in the passage or too short, or the passage is not one the sentence cites', () => {
    const results = judge([
      { number: 1, verdict: 'supported', passage: 'e1', quote: 'words that no passage of this fixture holds' },
      { number: 2, verdict: 'supported', passage: 'e1', quote: 'the fraction' },
      { number: 3, verdict: 'supported', passage: 'e2', quote: 'Some ferries run in fog' },
      { number: 4, verdict: 'supported', passage: 'e9', quote: 'Some ferries run in fog' },
    ]);
    expect(results.map((result) => [result.outcome, result.code])).toEqual([
      ['unclear', 'quote_not_in_cited_passages'],
      ['unclear', 'quote_too_short'],
      ['unclear', 'quote_not_in_cited_passages'],
      ['unclear', 'quote_not_in_cited_passages'],
    ]);
  });

  it('does not let a quote leave out a negation between its parts', () => {
    const [result] = judgeRepairVerdicts(
      [{ number: 1, verdict: 'supported', passage: 'e2', quote: 'Some ferries … stay in port' }],
      [sentence(1, 'Ferries stay in port.', ['e2'])],
      new Map([['e2', 'Some ferries never run in fog and stay in port.']]),
    );
    expect(result?.outcome).toBe('unclear');
  });

  it('keeps an unsupported verdict as it is: it is the checker’s word that the sentence adds something, and the only one that goes back', () => {
    expect(
      judge([{ number: 1, verdict: 'unsupported', kind: 'goes_beyond', problem: '"often" says more than "some".' }]),
    ).toEqual([{ number: 1, outcome: 'unsupported', kind: 'goes_beyond', problem: '"often" says more than "some".' }]);
  });

  it('accepts "no fact" for a sentence with no figure, and not for one with a figure or for most of a batch', () => {
    expect(judge([{ number: 1, verdict: 'no_claim' }])[0]).toEqual({ number: 1, outcome: 'no_claim' });
    expect(
      judgeRepairVerdicts([{ number: 1, verdict: 'no_claim' }], [sentence(1, 'There are eight of them.')], texts)[0],
    ).toEqual({ number: 1, outcome: 'unclear', code: 'no_claim_without_ground' });
    // Three of four sentences "no fact" is not credible: they become unclear (a lone one in a batch is allowed).
    const many = judge([1, 2, 3, 4].map((number): RepairVerdict => ({ number, verdict: 'no_claim' })));
    expect(many.map((result) => result.outcome)).toEqual(['unclear', 'unclear', 'unclear', 'unclear']);
    expect(many[0]?.code).toBe('too_many_no_claim');
  });
});

describe('the reply of the checker', () => {
  const asked = [sentence(7, 'Precision measures quality.'), sentence(8, 'Ferries often run in fog.', ['e2'])];
  const schema = supportRepairSchema(asked, passages);

  it('is one verdict for every sentence in order, with the passage and the words of a supported one, judged by code', () => {
    const answer = schema.parse({
      sentences: [
        { n: 7, verdict: 'supported', passage: 'e1', quote: 'the fraction of relevant instances' },
        { n: 8, verdict: 'unsupported', kind: 'goes_beyond', problem: '"often" says more than "some".' },
      ],
    });
    expect(answer.sentences.map((entry) => [entry.number, entry.outcome])).toEqual([
      [7, 'supported'],
      [8, 'unsupported'],
    ]);
  });

  it('refuses a reply that skips a sentence, repeats one, gives a supported verdict with no passage or one that is not a handle, or says "unclear"', () => {
    expect(() => schema.parse({ sentences: [] })).toThrow();
    expect(() => schema.parse({ sentences: [{ n: 7, verdict: 'no_claim' }] })).toThrow();
    expect(() =>
      schema.parse({
        sentences: [
          { n: 8, verdict: 'no_claim' },
          { n: 7, verdict: 'no_claim' },
        ],
      }),
    ).toThrow();
    expect(() =>
      schema.parse({
        sentences: [
          { n: 7, verdict: 'supported', quote: 'the fraction of relevant instances' },
          { n: 8, verdict: 'no_claim' },
        ],
      }),
    ).toThrow();
    expect(() =>
      schema.parse({
        sentences: [
          { n: 7, verdict: 'supported', passage: 'passage one', quote: 'the fraction of relevant instances' },
          { n: 8, verdict: 'no_claim' },
        ],
      }),
    ).toThrow();
    expect(() =>
      schema.parse({
        sentences: [
          { n: 7, verdict: 'unclear' },
          { n: 8, verdict: 'no_claim' },
        ],
      }),
    ).toThrow();
  });
});
