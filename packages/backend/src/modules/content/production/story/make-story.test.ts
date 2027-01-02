import { describe, expect, it } from 'vitest';
import type { EvidencePassage } from '../evidence.js';
import { sentencesOf } from './fact-check.js';
import type { Ask } from './ask.js';
import { tellStory } from './make-story.js';
import type { StoryPlan } from './story-plan.js';
import type { WrittenStory } from './story-writer.js';

/** The whole way with a model that answers from a script: what is asked, in which order, and what a wrong answer comes to. */
const passage = (handle: string, text: string): EvidencePassage => ({
  handle,
  text,
  claimId: `claim-${handle}`,
  pageId: 'page-1',
});
const research = {
  brief: 'Three keepers',
  passages: [passage('e1', 'The lamp of the lighthouse was dark on 15 December 1900, a passing steamer reported.')],
  pages: [{ url: 'https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse' }],
};
const beat = { link: 'but' as const, what: 'The lamp went dark', see: 'a dark lamp', strong: [], cites: ['e1'] };
const plan: StoryPlan = {
  follow: 'the keepers',
  wants: 'to keep the light',
  stake: 'three lives',
  beats: [{ ...beat, link: 'open' }, beat, beat, beat, beat],
  inside: null,
  thread: { object: 'the lamp', opens: 'dark', closes: 'lit', cites: ['e1'] },
  lastLine: 'The lamp was lit again.',
};
const LETTERS = 'bdfgklmnprst';
/** Thirty words that no other paragraph has. */
const filler = (index: number): string =>
  `${Array.from({ length: 30 }, (_, at) => `${LETTERS[index % 12] ?? ''}a${LETTERS[at % 12] ?? ''}o`).join(' ')}.`;
const told = (first: string): WrittenStory => ({
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came to the rock first?'],
  paragraphs: [
    { text: first, strong: [], cites: ['e1'], see: 'A lamp on a rock.' },
    ...Array.from({ length: 11 }, (_, index) => ({
      text: filler(index),
      strong: [],
      cites: [],
      see: `Room ${String(index)}.`,
    })),
  ],
});
const RIGHT = 'The lamp was dark.';
const WRONG = 'The lamp was dark. The keepers were afraid.';
const facts = (story: WrittenStory): string =>
  JSON.stringify({
    sentences: sentencesOf(story).map(({ number, text }) =>
      text.includes('afraid')
        ? { n: number, verdict: 'not-said', words: 'were afraid', problem: 'No passage tells what they felt.' }
        : { n: number, verdict: 'loose' },
    ),
  });

const NOTHING_WRONG = '{"times": [], "who": [], "claims": [], "wrong": []}';

const scripted = (
  replies: Readonly<Record<string, string>>,
): {
  readonly ask: Ask;
  readonly asked: string[];
  readonly requests: ReadonlyMap<string, string>;
} => {
  const asked: string[] = [];
  const requests = new Map<string, string>();
  return {
    asked,
    requests,
    ask: (step, { user }) => {
      asked.push(step);
      requests.set(step, user);
      const reply = replies[step] ?? (step.startsWith('expert-') ? NOTHING_WRONG : undefined);
      return reply === undefined ? Promise.reject(new Error(`nobody expected ${step}`)) : Promise.resolve(reply);
    },
  };
};
/** Three repairs that change nothing. */
const stubborn = (story: WrittenStory) => ({
  mended: '{"paragraphs": {}}',
  'facts-again': facts(story),
  'mended-again': '{"paragraphs": {}}',
  'facts-last': facts(story),
  'mended-last': '{"paragraphs": {}}',
  'facts-end': facts(story),
});
const start = { plan: JSON.stringify(plan), draft: JSON.stringify(told(WRONG)) };

describe('telling a story', () => {
  it('asks for nothing more when the edited story is right', async () => {
    const { ask, asked } = scripted({ ...start, edit: JSON.stringify(told(RIGHT)), facts: facts(told(RIGHT)) });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'told', story: told(RIGHT) });
    expect(asked).toEqual(['plan', 'draft', 'edit', 'facts', 'expert-one-facts', 'expert-two-facts']);
  });
  it('mends what is not proven, and checks the whole again', async () => {
    const { ask, asked } = scripted({
      ...start,
      edit: JSON.stringify(told(WRONG)),
      facts: facts(told(WRONG)),
      mended: JSON.stringify({ paragraphs: { 0: { text: RIGHT, cites: ['e1'] } } }),
      'facts-again': facts(told(RIGHT)),
    });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'told', story: told(RIGHT) });
    expect(asked.filter((step) => !step.startsWith('expert-')).slice(3)).toEqual(['facts', 'mended', 'facts-again']);
  });
  it('mends what an expert finds in a sentence that a passage seems to say', async () => {
    const wrong = told('A passing steamer saw the lamp go dark.');
    const finding = {
      at: 'p1',
      words: 'saw the lamp go dark',
      kind: 'sure',
      proof: 'The lamp of the lighthouse was dark on 15 December 1900',
      problem: 'It was dark already.',
    };
    const said = (...found: object[]) => JSON.stringify({ wrong: found });
    const { ask, requests } = scripted({
      ...start,
      edit: JSON.stringify(wrong),
      facts: facts(wrong),
      'expert-one-facts': said(),
      'expert-two-facts': said(
        finding,
        { ...finding, words: 'the lamp', proof: 'the lamp had burned all night long without oil' },
        { ...finding, at: 'p2' },
      ),
      mended: JSON.stringify({ paragraphs: { 0: { text: RIGHT, cites: ['e1'] } } }),
      'facts-again': facts(told(RIGHT)),
    });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'told', story: told(RIGHT) });
    // The two findings without a proof, or about words that are not there, are not passed on.
    expect(requests.get('mended')?.match(/^- .*/gmu)).toEqual([expect.stringContaining('It was dark already.')]);
  });
  it('cuts a sentence that stays unproven after three repairs', async () => {
    const { ask } = scripted({
      ...start,
      edit: JSON.stringify(told(WRONG)),
      facts: facts(told(WRONG)),
      ...stubborn(told(WRONG)),
    });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'told', story: told(RIGHT) });
  });
  it('reads the story again when a whole paragraph went, because "he" in the next one may be somebody else now', async () => {
    const [first, ...others] = told(RIGHT).paragraphs;
    if (first === undefined) throw new Error('no paragraph');
    const story = (...middle: readonly string[]): WrittenStory => ({
      ...told(RIGHT),
      paragraphs: [first, ...middle.map((text) => ({ ...first, text, see: `${text} Here.` })), ...others],
    });
    const whole = story('Harrison was afraid.', 'He went home that night.');
    const { ask, asked } = scripted({
      ...start,
      edit: JSON.stringify(whole),
      facts: facts(whole),
      ...stubborn(whole),
      'facts-cut': facts(story('He went home that night.')),
      'expert-one-facts-cut': JSON.stringify({
        wrong: [
          {
            at: 'p2',
            words: 'He went home',
            proof: 'The lamp of the lighthouse was dark',
            problem: 'That was Harrison.',
          },
        ],
      }),
    });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'told', story: told(RIGHT) });
    expect(asked).toContain('facts-cut');
  });
  it('shows the editor the draft as the faults count it', async () => {
    const [first, second, ...others] = told(RIGHT).paragraphs;
    const draft = {
      ...told(RIGHT),
      paragraphs: [
        first,
        { ...second, text: 'Nobody came.', see: 'the same' },
        ...others,
        { ...first, text: 'In 1702 it burned.' },
      ],
    };
    const { ask, requests } = scripted({
      ...start,
      draft: JSON.stringify(draft),
      edit: JSON.stringify(told(RIGHT)),
      facts: facts(told(RIGHT)),
    });
    await tellStory(ask, research);
    // The second paragraph stands in the first by now, so the wrong one is number 11 and not 12.
    expect(requests.get('edit')).toContain('- paragraphs.11: the cited passages do not write these figures so: 1702');
    expect(requests.get('edit')).toContain(`${RIGHT} Nobody came.`);
  });
  it('gives up when too little is left', async () => {
    const story = { ...told(WRONG), paragraphs: told(WRONG).paragraphs.map((each) => ({ ...each, text: WRONG })) };
    const { ask } = scripted({
      ...start,
      edit: JSON.stringify(story),
      facts: facts(story),
      ...stubborn(story),
    });
    expect(await tellStory(ask, research)).toMatchObject({ kind: 'failed', step: 'facts' });
  });
  it('says so when the research holds no story', async () => {
    const { ask } = scripted({ plan: '{"noStory": "Nobody is named."}' });
    expect(await tellStory(ask, research)).toEqual({ kind: 'none', why: 'Nobody is named.' });
  });
  it('does not take a check that cannot be read for a proof', async () => {
    const { ask } = scripted({
      ...start,
      edit: JSON.stringify(told(RIGHT)),
      facts: 'yes',
      'facts-mended': 'yes',
      'facts-mended-again': 'yes',
    });
    await expect(tellStory(ask, research)).rejects.toThrow('gave no verdict');
  });
});
