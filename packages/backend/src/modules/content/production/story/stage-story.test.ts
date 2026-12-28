import type { Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import type { Ask } from './ask.js';
import type { ToldStory } from './make-story.js';
import type { Eyes } from './look-at-pictures.js';
import { stageStory } from './stage-story.js';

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
      return Promise.resolve(stills.map(({ paragraph }) => `${paragraph} | a lamp | nothing`).join('\n'));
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
      const all = ['Picture p1 | a lamp | nothing', '- p2 | a hand | the thing in it'];
      return Promise.resolve(all.slice(0, steps.length).join('\n'));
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
      'pictures-seen-3': '{}',
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ staging: { stages: [{ light: 'night' }] } });
  });

  it('takes each stage from the try whose pictures were better', async () => {
    const stage = (p: string, shot: string, state: string) => ({
      kind: 'scene',
      place: 'study',
      light: 'night',
      things: { lamp: { is: 'lamp', state } },
      beats: [{ p, shot, main: 'lamp' }],
    });
    const { ask, eyes, asked } = scripted({
      pictures: JSON.stringify({ thread: 'lamp', stages: [stage('p1', 'alone', 'lit'), stage('p2', 'alone', 'lit')] }),
      'right-0': FALSE,
      'pictures-seen-1': JSON.stringify({ stages: [stage('p1', 'in-hand', 'dark'), stage('p2', 'close', 'dark')] }),
      'right-1': '{"p1":{"verdict":"false","why":"","do":""},"p2":{"verdict":"good"}}',
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      staging: { stages: [{ beats: [{ shot: 'alone' }] }, { beats: [{ shot: 'close' }] }] },
      verdicts: { p1: { verdict: 'good' }, p2: { verdict: 'good' } },
    });
    expect(asked.at(-1)).toBe('right-1');
  });

  it('looks at a thing it had to draw before the thing goes into a picture', async () => {
    const wants = JSON.parse(staging('lamp', 'dark')) as { stages: { things: object }[] };
    const written = JSON.stringify({
      ...wants,
      make: { 'oil-lamp': { words: 'an oil lamp', height: 14, rest: 'table' } },
      stages: [{ ...wants.stages[0], things: { lamp: { is: 'lamp' }, old: { drawn: 'oil-lamp' } } }],
    });
    const strokes = (r: number) =>
      JSON.stringify({
        strokes: [
          { draw: 'circle', at: [50, 50], r, tone: 'ink' },
          { draw: 'bar', from: [50, 5], to: [50, 95], width: 6, tone: 'ink' },
        ],
      });
    const { ask, eyes, asked } = scripted({
      pictures: written,
      'thing-oil-lamp': strokes(20),
      'right-oil-lamp-1': '{"p1":{"verdict":"unreadable","why":"It is a wheel.","do":""}}',
      'thing-oil-lamp-seen-1': strokes(40),
      'right-oil-lamp-2': '{"p1":{"verdict":"good"}}',
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      staging: { drawings: [{ id: 'oil-lamp.v1', strokes: [{ r: 40 }, {}] }] },
    });
    expect(asked).toContain('seen-oil-lamp-1-0');
  });

  it('tells the story without a thing that nobody recognises after three drawings', async () => {
    const wants = JSON.parse(staging('lamp', 'dark')) as { stages: { things: object }[] };
    const written = JSON.stringify({
      ...wants,
      make: { lift: { words: 'a lift', height: 60, rest: 'ground' } },
      stages: [{ ...wants.stages[0], things: { lamp: { is: 'lamp' }, cab: { drawn: 'lift' } } }],
    });
    const strokes =
      '{"strokes":[{"draw":"circle","at":[50,50],"r":30,"tone":"ink"},{"draw":"bar","from":[50,5],"to":[50,95],"width":6,"tone":"ink"}]}';
    const unlike = '{"p1":{"verdict":"unreadable","why":"It is a gallows.","do":""}}';
    const { ask, eyes, asked } = scripted({
      pictures: written,
      'thing-lift': strokes,
      'right-lift-1': unlike,
      'thing-lift-seen-1': strokes,
      'right-lift-2': unlike,
      'thing-lift-seen-2': strokes,
      'right-lift-3': unlike,
      'pictures-without': JSON.stringify({ stages: { 0: { things: { lamp: { is: 'lamp' } } } } }),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', staging: { drawings: [] } });
    expect(asked.slice(-3)).toEqual(['pictures-without', 'seen-0-0', 'right-0']);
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
