import type { Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import type { Ask } from './ask.js';
import type { ToldStory } from './make-story.js';
import { stageStory, type Eyes } from './stage-story.js';

const TOLD: ToldStory = {
  plan: {
    title: 'The lamp',
    turn: 'It goes dark.',
    thread: { object: 'the lamp', opens: 'It burns.', closes: 'It is dark.' },
    beats: [],
  } as unknown as ToldStory['plan'],
  story: {
    title: 'The lamp',
    dek: 'A light on a rock.',
    paragraphs: [
      { text: 'The lamp burns.', strong: [], cites: [] },
      { text: 'Then it goes dark.', strong: [], cites: [] },
    ],
    questions: [],
  },
};
const staging = (first: string, last: string): string =>
  JSON.stringify({
    thread: 'lamp',
    stages: [
      {
        kind: 'scene',
        place: 'study',
        light: 'night',
        things: { lamp: { is: first } },
        beats: [
          { p: 'p1', shot: 'alone', main: 'lamp' },
          { p: 'p2', shot: 'in-hand', main: 'lamp', now: { lamp: last } },
        ],
      },
    ],
  });
const GOOD = '{"p1":{"verdict":"good"},"p2":{"verdict":"good"}}';
const FALSE = '{"p1":{"verdict":"good"},"p2":{"verdict":"false","why":"The lamp burns.","do":"A dark lamp."}}';

/** Answers from a script, and draws each beat as the words of its beat, so that a changed beat is a changed picture. */
function scripted(replies: Readonly<Record<string, string>>) {
  const asked: string[] = [];
  const answer = (step: string): Promise<string> => {
    asked.push(step);
    const reply = replies[step];
    return reply === undefined ? Promise.reject(new Error(`nobody expected ${step}`)) : Promise.resolve(reply);
  };
  const ask: Ask = answer;
  const looked: string[][] = [];
  const eyes: Eyes = {
    draw: ({ stages }: Staging) =>
      Promise.resolve(
        stages.flatMap((stage) => stage.beats.map((beat) => ({ paragraph: beat.p, jpeg: JSON.stringify(beat) }))),
      ),
    look: (step, { stills }) => {
      asked.push(step);
      looked.push(stills.map(({ paragraph }) => paragraph));
      return Promise.resolve(
        JSON.stringify(Object.fromEntries(stills.map(({ paragraph }) => [paragraph, { see: 'a lamp', unclear: '' }]))),
      );
    },
  };
  return { ask, eyes, asked, looked };
}

describe('staging a story', () => {
  it('is done when the eye finds nothing wrong', async () => {
    const { ask, eyes, asked } = scripted({ pictures: staging('lamp', 'dark'), 'right-0': GOOD });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', verdicts: { p2: { verdict: 'good' } } });
    expect(asked).toEqual(['pictures', 'seen-0-0', 'right-0']);
  });

  it('sends back what somebody saw wrong, and looks again only at what changed', async () => {
    const mend = JSON.stringify({
      stages: {
        0: {
          beats: [
            { p: 'p1', shot: 'alone', main: 'lamp' },
            { p: 'p2', shot: 'alone', main: 'lamp', now: { lamp: 'dark' } },
          ],
        },
      },
    });
    const { ask, eyes, looked } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'pictures-seen-1': mend,
      'right-1': '{"p2":{"verdict":"good"}}',
    });
    const made = await stageStory(ask, eyes, TOLD);
    expect(looked).toEqual([['p1', 'p2'], ['p2']]);
    expect(made).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ beats: [{ shot: 'alone' }, { shot: 'alone' }] }] },
      verdicts: { p1: { verdict: 'good' }, p2: { verdict: 'good' } },
    });
  });

  it('takes an answer with other names, and asks again when a picture was left out', async () => {
    const { ask, eyes } = scripted({ pictures: staging('lamp', 'dark'), 'right-0': GOOD });
    const steps: string[] = [];
    const look: Eyes['look'] = (step) => {
      steps.push(step);
      const all = { 'Picture p1': { see: 'a lamp' }, 'Picture p2': { see: 'a hand' } };
      return Promise.resolve(JSON.stringify(steps.length === 1 ? { 'Picture p1': all['Picture p1'] } : all));
    };
    expect(await stageStory(ask, { ...eyes, look }, TOLD)).toMatchObject({ kind: 'staged' });
    expect(steps).toEqual(['seen-0-0', 'seen-0-0-again']);
  });

  it('keeps the better staging when a repair makes it worse', async () => {
    const worse = JSON.stringify({
      stages: {
        0: {
          light: 'day',
          beats: [
            { p: 'p1', shot: 'in-hand', main: 'lamp' },
            { p: 'p2', shot: 'alone', main: 'lamp' },
          ],
        },
      },
    });
    const bad = '{"p1":{"verdict":"false","why":"","do":""},"p2":{"verdict":"unreadable","why":"","do":""}}';
    const { ask, eyes } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'pictures-seen-1': worse,
      'right-1': bad,
      'pictures-seen-2': '{}',
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ staging: { stages: [{ light: 'night' }] } });
  });

  it('mends what the code refuses twice, and then says what stayed wrong', async () => {
    const wrong = staging('torch', 'dark');
    const { ask, eyes, asked } = scripted({
      pictures: wrong,
      'pictures-mended': wrong,
      'pictures-mended-again': wrong,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'failed', step: 'pictures' });
    expect(asked).toEqual(['pictures', 'pictures-mended', 'pictures-mended-again']);
  });
});
