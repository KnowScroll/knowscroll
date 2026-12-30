import { describe, expect, it } from 'vitest';
import { MANCHESTER_PARTS } from '../../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { MORE_REPAIRS } from './ask.js';
import { readPictures } from './stage-writer.js';
import { stageStory } from './stage-story.js';
import { TOLD, staging, GOOD, FALSE, scripted, WITH_OIL_LAMP } from './stage-story.fixture.js';

describe('the approved story', () => {
  it('passes every rule for pictures as it is, so a new rule that refuses it is seen here first', () => {
    const { title, staging: approved, paragraphs } = MANCHESTER_PARTS;
    const input = {
      title,
      pages: paragraphs.map(({ id, text, kind }) => ({ id, text, see: text, quote: kind === 'quote' })),
      thread: { object: 'the strongbox', opens: 'It leaves.', closes: 'It stays.' },
      sketches: 'of-things' as const,
    };
    expect(readPictures(JSON.stringify({ thread: approved.thread, stages: approved.stages }), input)).toMatchObject({
      ok: true,
    });
  });
});

describe('staging a story', () => {
  it('is done when the eye finds nothing wrong', async () => {
    const { ask, eyes, asked } = scripted({ pictures: staging('lamp', 'dark'), 'right-0': GOOD });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', verdicts: { p2: { verdict: 'good' } } });
    // What the library draws needs nobody to look at it.
    expect(asked).toEqual(['pictures', 'right-0']);
  });

  it('has two readers compare the pictures, and the harder verdict counts', async () => {
    const strict = '{"p1":{"verdict":"weak","why":"Nobody is there.","do":"The keeper."},"p2":{"verdict":"good"}}';
    const { ask, eyes, requests } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'right-0-strict': strict,
      'pictures-seen-1': '{}',
      'pictures-seen-2': '{}',
      'pictures-seen-3': '{}',
      'pictures-seen-4': '{}',
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      verdicts: { p1: { verdict: 'weak', why: 'Nobody is there.' }, p2: { verdict: 'false', why: 'The lamp burns.' } },
    });
    expect(requests.get('pictures-seen-1')).toContain('Nobody is there.');
    expect(requests.get('pictures-seen-1')).toContain('The lamp burns.');
  });

  it('sends back what is wrong, and compares again only what changed', async () => {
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
    const { ask, eyes, requests } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'pictures-seen-1': mend,
      'right-1': '{"p2":{"verdict":"good"}}',
    });
    const made = await stageStory(ask, eyes, TOLD);
    expect(requests.get('right-0')).toContain('One verdict for each of: p1, p2.');
    expect(requests.get('right-1')).toContain('One verdict for each of: p2.');
    expect(made).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ beats: [{ shot: 'alone' }, { shot: 'alone' }] }] },
      verdicts: { p1: { verdict: 'good' }, p2: { verdict: 'good' } },
    });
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
      'pictures-seen-4': '{}',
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

  it('begins no new round of pictures when few questions are left, and keeps what it has', async () => {
    const { ask, eyes, asked } = scripted({ pictures: staging('lamp', 'lit'), 'right-0': FALSE });
    expect(await stageStory(ask, { ...eyes, questionsLeft: () => 20 }, TOLD)).toMatchObject({
      kind: 'staged',
      verdicts: { p2: { verdict: 'false' } },
    });
    expect(asked).toEqual(['pictures', 'right-0']);
  });

  it('is told once that the story begins without its yellow thing, and not again in every round', async () => {
    const inside = {
      place: 'body',
      things: { nerve: { is: 'nerve' } },
      beats: [{ p: 'p1', shot: 'alone', main: 'nerve' }],
    };
    const lit = { place: 'study', things: { lamp: { is: 'lamp' } }, beats: [{ p: 'p2', shot: 'alone', main: 'lamp' }] };
    const stages = [inside, lit].map((stage) => ({ kind: 'scene', light: 'night', ...stage }));
    const { ask, eyes, asked } = scripted({
      pictures: JSON.stringify({ thread: 'lamp', stages }),
      'pictures-mended': '{}',
      'right-0': FALSE,
      ...Object.fromEntries([1, 2, 3, 4].map((round) => [`pictures-seen-${String(round)}`, '{}'])),
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged' });
    expect(asked.filter((step) => step.endsWith('-mended'))).toEqual(['pictures-mended']);
  });

  it('is told in every round that people are sketched, because each round can bring new sketches', async () => {
    const sketch = {
      kind: 'sketch',
      sheet: 'night',
      words: 'two men and a lamp',
      thread: true,
      beats: [
        { p: 'p1', shows: 'Two men hold a lamp.' },
        { p: 'p2', shows: 'Two men hold a dark lamp.' },
      ],
    };
    const { ask, eyes, asked } = scripted({
      pictures: staging('lamp', 'lit'),
      'right-0': FALSE,
      'pictures-seen-1': JSON.stringify({ stages: { 0: sketch } }),
      'pictures-seen-1-mended': staging('lamp', 'dark'),
      'right-1': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', verdicts: { p2: { verdict: 'good' } } });
    expect(asked).toContain('pictures-seen-1-mended');
  });

  it('lays a repair over the answer also when it says "make": null', async () => {
    const { stages } = JSON.parse(staging('lamp', 'dark')) as { readonly stages: readonly object[] };
    const change = { stages: { 0: stages[0] } };
    const { ask, eyes } = scripted({
      pictures: WITH_OIL_LAMP,
      'thing-oil-lamp': '-',
      'thing-oil-lamp-mended': '-',
      'thing-oil-lamp-mended-again': '-',
      // Nobody could draw the lamp, so the pictures have to do without it.
      'pictures-without': JSON.stringify({ ...change, make: null }),
      'pictures-without-mended': JSON.stringify(change),
      'pictures-without-mended-again': JSON.stringify(change),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged' });
  });

  it('mends what cannot be drawn four times, and then says what stayed wrong', async () => {
    const wrong = staging('torch', 'dark');
    const steps = ['pictures', ...MORE_REPAIRS.map((again) => `pictures-${again}`)];
    const { ask, eyes, asked } = scripted(Object.fromEntries(steps.map((step) => [step, wrong])));
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'failed', step: 'pictures' });
    expect(asked).toEqual(steps);
  });
});
