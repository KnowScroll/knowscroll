import { describe, expect, it } from 'vitest';
import {
  essayText,
  exampleText,
  judgeFixText,
  labelsOfPicture,
  nearestExamples,
  repairText,
  type LibraryExample,
  type WriteSample,
} from './request.js';
import { LIVE_PICTURE_WRITER_INSTRUCTIONS } from './writer-instructions.js';

const example = (key: string, over: Partial<LibraryExample> = {}): LibraryExample => ({
  key,
  essay: `Essay ${key}`,
  kind: 'flow',
  labels: [],
  paragraphs: [],
  code: `// ${key}`,
  judgeTotal: 8,
  ...over,
});

const SAMPLE: WriteSample = {
  scroll: 'How a piston engine turns heat into motion',
  picture: {
    id: 'p1',
    kind: 'cycle',
    title: 'The four strokes',
    items: [
      { id: 'i1', label: 'Intake stroke' },
      { id: 'i2', label: 'Compression stroke' },
    ],
  },
  steps: [
    {
      paragraph: 'The piston draws air and fuel into the cylinder.',
      state: { upTo: 1, lit: ['i1'] },
      links: [{ phrase: 'draws air', part: 'i1' }],
    },
    { paragraph: undefined, state: { upTo: 2 }, links: [] },
    { paragraph: 'Then it squeezes the mixture.', state: { upTo: 2, lit: ['i2'] }, links: [] },
  ],
};

describe('the essay the writer is shown', () => {
  it('numbers the states in the order the reader goes through them, marks a step only a control reaches, and names the tappable phrases', () => {
    const text = essayText(SAMPLE);
    expect(text).toContain('Essay: "How a piston engine turns heat into motion"');
    expect(text).toContain(
      'The picture goes through 3 states, in this order; onState receives them as state.beat 0 to 2.',
    );
    expect(text).toContain(
      'Paragraph 1 (state {"upTo":1,"lit":["i1"]}):\nThe piston draws air and fuel into the cylinder.',
    );
    expect(text).toContain('Phrases the reader can tap: "draws air" points at part i1');
    expect(text).toContain('Step 2 (no paragraph: the reader reaches this state with a control; state {"upTo":2})');
    expect(text).toContain('Paragraph 3 (state {"upTo":2,"lit":["i2"]}):\nThen it squeezes the mixture.');
    expect(text).toContain('(kind "cycle"; draw the mechanism, this kind is only the writer\'s fallback)');
    expect(text).toContain('"label": "Intake stroke"');
    expect(text.endsWith('then the program.')).toBe(true);
  });

  it('is cut to what the harness takes (an item of 32,768 characters at most), keeping the ask whole', () => {
    const long = { ...SAMPLE, steps: [{ paragraph: 'x'.repeat(60_000), state: {}, links: [] }] };
    const text = essayText(long);
    expect(text.length).toBeLessThanOrEqual(30_000);
    expect(text.endsWith('then the program.')).toBe(true);
  });

  it('reads the labels of whatever shape a picture has', () => {
    expect(labelsOfPicture({ steps: [{ label: 'a' }, { label: 'b' }] })).toEqual(['a', 'b']);
    expect(labelsOfPicture({ rows: [{ label: 'r' }], cells: [{ text: 'c' }] })).toEqual(['r']);
    expect(labelsOfPicture({ cells: [{ text: 'c1' }, { text: 'c2' }] })).toEqual(['c1', 'c2']);
    expect(labelsOfPicture({ statement: {} })).toEqual([]);
  });
});

describe('the examples nearest to a picture', () => {
  it('takes the two most alike by shared words, a likeness of the same kind counting a little more, never the picture’s own essay', () => {
    const near = example('engine', {
      essay: 'How a diesel engine compresses air and fuel',
      kind: 'cycle',
      labels: ['Intake stroke', 'Compression stroke'],
      paragraphs: ['The piston draws air into the cylinder and squeezes the mixture.'],
    });
    const middling = example('pump', {
      essay: 'How a pump moves fluid',
      kind: 'cycle',
      paragraphs: ['The piston moves fluid.'],
    });
    const far = example('stars', { essay: 'Why stars shine', kind: 'flow', paragraphs: ['Hydrogen fuses.'] });
    const own = example('own', {
      essay: SAMPLE.scroll,
      kind: 'cycle',
      labels: ['Intake stroke'],
      paragraphs: [SAMPLE.steps[0]?.paragraph ?? ''],
    });
    expect(nearestExamples(SAMPLE, [far, own, middling, near]).map((e) => e.key)).toEqual(['engine', 'pump']);
    expect(nearestExamples(SAMPLE, [far, own, middling, near], 1).map((e) => e.key)).toEqual(['engine']);
    expect(nearestExamples(SAMPLE, [own])).toEqual([]);
    expect(nearestExamples(SAMPLE, [])).toEqual([]);
  });

  it('breaks a tie by key, so the same request always shows the same examples', () => {
    const one = example('b', { paragraphs: [] });
    const two = example('a', { paragraphs: [] });
    expect(
      nearestExamples({ ...SAMPLE, scroll: 'zzz', steps: [], picture: { kind: 'grid' } }, [one, two]).map((e) => e.key),
    ).toEqual(['a', 'b']);
  });

  it('shows an example as what its paragraphs were about, then its program', () => {
    expect(exampleText(example('e', { labels: ['One', 'Two'], paragraphs: ['p', 'q'], code: 'draw();' }))).toBe(
      '"Essay e" (2 paragraphs; the paragraphs talk about: One; Two)\ndraw();',
    );
  });
});

describe('the repair request', () => {
  it('lists the faults and what to do about each, including the time limits', () => {
    const text = repairText('- outside: "x" (paragraph 2)');
    expect(text).toContain('It found these faults:\n- outside: "x" (paragraph 2)');
    expect(text).toContain('kit.blockPart');
    expect(text).toContain('timeout: the program must build in under 2 seconds');
    expect(text.endsWith('Answer with the full JSON object again (same keys), nothing else.')).toBe(true);
    expect(repairText('')).toContain('- none');
  });
});

describe('the judge-fix request', () => {
  const scores = { mechanism: 1, labels: 0, follows: 2, readable: 1, plate: 1 };
  it('gives the scores per criterion, the gate and the fixes in order, and asks for the whole program back with nothing else redesigned', () => {
    const text = judgeFixText(scores, 5, ['Put the label inside the box.', 'Draw the valve larger.']);
    expect(text).toContain('gave it 5 of 10');
    expect(text).toContain('only at 6 or more');
    for (const line of [
      '- mechanism 1 of 2',
      '- labels 0 of 2',
      '- follows 2 of 2',
      '- readable 1 of 2',
      '- plate 1 of 2',
    ])
      expect(text).toContain(line);
    expect(text).toContain(
      'named these fixes, the most important first:\n1. Put the label inside the box.\n2. Draw the valve larger.',
    );
    expect(text).toContain('program given as judged_answer and change nothing else');
    expect(text).toContain('Do not redesign the picture');
    expect(text).toContain('Keep the data, the states, the order of the paragraphs and the labels the essay gives');
    expect(text.endsWith('Answer with the full JSON object again (same keys), the whole program, nothing else.')).toBe(
      true,
    );
    expect(judgeFixText(scores, 5, [])).toContain('- none');
  });
});

describe('the writer’s instructions', () => {
  it('fit the harness (32,768 characters), keep the prototype’s rules and name the context items they rely on', () => {
    expect(LIVE_PICTURE_WRITER_INSTRUCTIONS.length).toBeLessThan(32_768);
    for (const word of [
      'kit.label',
      'kit.follow',
      'kit.drag',
      'MIX.reached',
      'at most 200 lines',
      'A complete example',
      'ONE JSON object',
      'previous_answer and checker_faults',
      'judged_answer and judge_fixes',
      '&amp; &lt; &gt;',
    ])
      expect(LIVE_PICTURE_WRITER_INSTRUCTIONS).toContain(word);
    // The worked example is carried whole, with its template placeholders written as the program wrote them.
    expect(LIVE_PICTURE_WRITER_INSTRUCTIONS).toContain('rotate(${tilt.toFixed(2)} ${PIV.x} ${PIV.y})');
  });
});
