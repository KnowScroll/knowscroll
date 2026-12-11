import { describe, expect, it } from 'vitest';
import {
  JUDGE_INSTRUCTIONS,
  judgedIndexes,
  judgeQuestion,
  LIVE_PICTURE_GATE,
  MAX_JUDGED_STATES,
  parseVerdict,
  passesGate,
} from './judge.js';

describe('the gate', () => {
  it('is 6 of 10: above the fixed pictures (about 4) and MiniMax’s best of three (5.0) in round 6, and a total on the gate passes', () => {
    expect(LIVE_PICTURE_GATE).toBe(6);
    expect(passesGate(6)).toBe(true);
    expect(passesGate(10)).toBe(true);
    expect(passesGate(5)).toBe(false);
    expect(passesGate(0)).toBe(false);
  });
});

describe('reading the judge’s answer', () => {
  it('reads the lines the rubric asks for and sums the five scores itself, whatever total the judge wrote', () => {
    const verdict = parseVerdict(
      'SCORES mechanism=2 labels=1 follows=2 readable=2 plate=0 total=9\nFIX: put the label inside the chamber\nFIX: draw the valves as flaps',
    );
    expect(verdict).toEqual({
      scores: { mechanism: 2, labels: 1, follows: 2, readable: 2, plate: 0 },
      total: 7,
      fixes: ['put the label inside the chamber', 'draw the valves as flaps'],
    });
  });

  it('reads a JSON object as well, the prototype’s own form, with its fixes', () => {
    const verdict = parseVerdict(
      '{"mechanism":1,"labels":1,"follows":1,"readable":2,"plate":1,"total":6,"fixes":["move the Sun","say \\"not to scale\\""]}',
    );
    expect(verdict?.total).toBe(6);
    expect(verdict?.fixes).toEqual(['move the Sun', 'say "not to scale"']);
  });

  it('gives at most four fixes and cuts a long one', () => {
    const lines = Array.from({ length: 6 }, (_, index) => `FIX: fix ${String(index)} ${'x'.repeat(400)}`).join('\n');
    const verdict = parseVerdict(`SCORES mechanism=2 labels=2 follows=2 readable=2 plate=2 total=10\n${lines}`);
    expect(verdict?.fixes).toHaveLength(4);
    expect(verdict?.fixes[0]).toHaveLength(300);
  });

  it('guesses nothing: a missing score, or one outside 0 to 2, is no verdict', () => {
    expect(parseVerdict('SCORES mechanism=2 labels=1 follows=2 readable=2 total=7')).toBeUndefined();
    expect(parseVerdict('SCORES mechanism=3 labels=1 follows=2 readable=2 plate=2')).toBeUndefined();
    expect(parseVerdict('looks good to me')).toBeUndefined();
    expect(parseVerdict('')).toBeUndefined();
  });

  it('has a rubric that names the five scores, the fix limit and the line form the parser reads', () => {
    for (const word of ['mechanism', 'labels', 'follows', 'readable', 'plate', 'at most four fixes', 'SCORES', 'FIX:'])
      expect(JUDGE_INSTRUCTIONS).toContain(word);
    expect(JUDGE_INSTRUCTIONS.length).toBeLessThan(8_000);
  });
});

describe('what the judge is shown', () => {
  it('looks at every paragraph up to eight, and spreads more evenly with the first and last always in', () => {
    expect(judgedIndexes(0)).toEqual([]);
    expect(judgedIndexes(3)).toEqual([0, 1, 2]);
    expect(judgedIndexes(8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const twelve = judgedIndexes(12);
    expect(twelve).toHaveLength(MAX_JUDGED_STATES);
    expect(twelve[0]).toBe(0);
    expect(twelve.at(-1)).toBe(11);
    expect(new Set(twelve).size).toBe(MAX_JUDGED_STATES);
  });

  it('puts each paragraph beside its picture and stays inside the 4,000 characters the judge accepts', () => {
    const question = judgeQuestion(
      Array.from({ length: 8 }, (_, index) => ({ label: `Paragraph ${String(index + 1)}`, text: 'w'.repeat(900) })),
    );
    expect(question.length).toBeLessThanOrEqual(4_000);
    expect(question).toContain('Picture 1 (Paragraph 1): ');
    expect(question).toContain('…');
    expect(judgeQuestion([{ label: 'Paragraph 1', text: 'Short.' }])).toContain('Picture 1 (Paragraph 1): Short.');
  });
});
