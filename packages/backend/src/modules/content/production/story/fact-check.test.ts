import { describe, expect, it } from 'vitest';
import { factFaults, readFacts, sentencesOf } from './fact-check.js';
import { readExpert } from './expert-read.js';
import { passages, problems } from './passages.fixture.js';
import { withoutWrong } from './without-wrong.js';

describe('the fact check', () => {
  const story = {
    title: 'The dark lamp',
    dek: 'A steamer passed a rock.',
    questions: ['Who came to the rock first?'],
    paragraphs: [
      { text: 'The lamp was dark. The keepers were afraid.', strong: [], cites: ['e1'], see: 'A dark lamp.' },
      { quote: 'The clock was stopped', by: 'the relief keeper', cites: ['e2'], see: 'A clock on a wall.' },
    ],
  };
  const input = { story, passages };
  const said = (n: number, proof: string) => ({ n, verdict: 'said', proof });
  const reply = (third: object, fourth: object) =>
    JSON.stringify({
      sentences: [
        said(1, 'was reported dark'),
        said(2, 'by a passing steamer'),
        third,
        fourth,
        said(5, 'clock was stopped, the beds'),
      ],
    });
  const afraid = { n: 4, verdict: 'not-said', words: 'were afraid', problem: 'No passage tells what they felt.' };

  it('names the paragraph that says more than its passages', () => {
    const result = readFacts(reply(said(3, 'was reported dark'), afraid), input);
    expect(result).toMatchObject({ ok: true, value: [{ words: 'were afraid', sentence: { at: 0 } }] });
    if (!result.ok) return;
    expect(factFaults(result.value)[0]).toMatchObject({ at: 'paragraphs.0' });
    expect(withoutWrong(story, result.value, [])?.story.paragraphs[0]).toMatchObject({ text: 'The lamp was dark.' });
  });
  it('takes an unproven sentence out of the line under the title, and gives up when nothing is left of it', () => {
    const { questions, paragraphs, title } = story;
    const two = { title, questions, paragraphs, dek: 'A steamer passed a rock. Its crew was afraid.' };
    const unproven = (text: string) => [
      { sentence: { number: 3, at: 'dek' as const, text, cites: [] }, words: '', problem: '' },
    ];
    expect(sentencesOf(two).filter(({ at }) => at === 'dek')).toHaveLength(2);
    expect(withoutWrong(two, unproven('Its crew was afraid.'), [])?.story.dek).toBe('A steamer passed a rock.');
    expect(withoutWrong(story, unproven('A steamer passed a rock.'), [])).toBeNull();
  });
  it('puts a line of the story under the title when nothing is left of the one that stood there', () => {
    const told = (text: string) => ({ text, strong: [], cites: ['e1'], see: 'A dark lamp.' });
    const longer = {
      ...story,
      paragraphs: [
        told('The lamp was dark that night in December. Then he saw a light on the rock. His men were cold.'),
        told('But nobody came to the landing that day. The steamer Archtor passed the rock in poor weather. Rain.'),
        told('The three keepers of the lighthouse had gone.'),
        told('Nobody has ever found one of the three men.'),
      ],
    };
    const wrong = {
      sentence: { number: 2, at: 'dek' as const, text: 'A steamer passed a rock.', cites: [] },
      words: '',
      problem: '',
    };
    const line = 'The steamer Archtor passed the rock in poor weather.';
    expect(withoutWrong(longer, [wrong], [])?.story.dek).toBe(line);
    const figure = { at: 'dek', problem: 'the cited passages do not write these figures so: 1901' };
    expect(withoutWrong(longer, [], [figure])?.story.dek).toBe(line);
    // Whoever reads the line first has not met Sully yet, unless the title names him.
    const rowed = 'Old Sully rowed to the rock in poor weather.';
    const sully = told(`A clockmaker called Sully came. ${rowed} Nobody slept on the same night.`);
    const [first = sully, ...others] = longer.paragraphs;
    const withSully = { ...longer, paragraphs: [first, sully, ...others, ...others.slice(-1)] };
    expect(withoutWrong(withSully, [wrong], [])?.story.dek).toBe(line);
    expect(withoutWrong({ ...withSully, title: 'The lamp of Sully' }, [wrong], [])?.story.dek).toBe(rowed);
    // A name that nobody knows yet is better than no story.
    const only = { ...withSully, paragraphs: [sully, sully, told('Rain.'), told('Rain.')] };
    expect(withoutWrong(only, [wrong], [])?.story.dek).toBe(rowed);
    // Only the end of the story has such a line, and that would give it away.
    expect(withoutWrong({ ...longer, paragraphs: longer.paragraphs.slice(2) }, [wrong], [])).toBeNull();
  });
  it('takes a proof in pieces, and none that stands in no passage', () => {
    const numbers = (third: string, fourth: string) => {
      const result = readFacts(reply(said(3, third), said(4, fourth)), input);
      return result.ok && result.value.map(({ sentence }) => sentence.number);
    };
    expect(numbers('the lamp had gone out', 'The lamp … was reported dark')).toEqual([3]);
    expect(numbers('was reported dark', 'The lamp')).toEqual([4]);
  });
  it('takes a proof that was copied with one word changed, and none with another number', () => {
    const near = said(3, 'The lamp of this lighthouse was reported dark on 15 December 1900');
    const other = said(4, 'The lamp of the lighthouse was reported dark on 16 December 1900');
    const result = readFacts(reply(near, other), input);
    expect(result.ok && result.value.map(({ sentence }) => sentence.number)).toEqual([4]);
  });
  it('lets no line with a number pass as one that only carries the reader on', () => {
    const carried = (text: string) => {
      const sentences = [said(1, 'was reported dark'), said(2, 'by a passing steamer'), { n: 3, verdict: 'carries' }];
      const told = { ...story, paragraphs: [{ text, strong: [], cites: ['e1'], see: 'the same' }] };
      const result = readFacts(JSON.stringify({ sentences }), { story: told, passages });
      return result.ok && result.value.length;
    };
    expect(carried('Then they looked.')).toBe(0);
    expect(carried('Three men were gone.')).toBe(1);
  });
  it('asks again when a sentence got no verdict', () => {
    expect(problems(readFacts('{"sentences": []}', input))).toContain('no verdict for 1, 2');
  });
  it('lets no line with a name pass as one that only carries the reader on', () => {
    const told = {
      ...story,
      paragraphs: [{ text: 'Then the king met Harrison.', strong: [], cites: ['e1'], see: 'the same' }],
    };
    const sentences = [said(1, 'was reported dark'), said(2, 'by a passing steamer'), { n: 3, verdict: 'carries' }];
    expect(readFacts(JSON.stringify({ sentences }), { story: told, passages })).toMatchObject({
      ok: true,
      value: [{ words: 'Then the king met Harrison.' }],
    });
  });
  it('leaves out a question that code found wrong, and keeps the story as long as it has another', () => {
    const two = { ...story, questions: ['Who came to the rock first?', 'What stood on amazon.com?'] };
    const fault = { at: 'questions.1', problem: 'it holds a web address' };
    expect(withoutWrong(two, [], [fault])?.story.questions).toEqual(['Who came to the rock first?']);
    expect(withoutWrong(story, [], [{ ...fault, at: 'questions.0' }])).toBeNull();
  });
});

describe('the expert', () => {
  const story = {
    title: 'The dark lamp',
    dek: 'A steamer passed a rock.',
    questions: ['Who came to the rock first?'],
    paragraphs: [
      { text: 'The lamp was dark. Nobody saw it.', strong: [], cites: ['e1'], see: 'A dark lamp.' },
      { text: 'The gate was open.', strong: [], cites: ['e2'], see: 'A gate.' },
    ],
  };
  const found = (at: string, words: string): readonly number[] => {
    const wrong = [{ at, words, proof: 'the gate was shut', problem: 'It was shut.' }];
    const read = readExpert(JSON.stringify({ wrong }), { story, passages });
    return read.ok ? read.value.map(({ sentence }) => sentence.number) : [];
  };
  it('is heard also when it writes the place in another way', () => {
    expect(found('p2', 'The gate was open')).toEqual([5]);
    expect(found('P2', 'The gate was open')).toEqual([5]);
    expect(found('paragraph 2', 'The gate was open')).toEqual([5]);
    expect(found('dek', 'A steamer passed')).toEqual([2]);
  });
  it('is heard about words that run over two sentences, and not about words that nobody wrote', () => {
    expect(found('p1', 'The lamp was dark. Nobody saw it.')).toEqual([3, 4]);
    expect(found('p1', 'The lamp was green.')).toEqual([]);
  });
});
