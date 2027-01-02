import { describe, expect, it } from 'vitest';
import { BoundReached } from './ask.js';
import { withRepeats } from './picture-check.js';
import { stageStory } from './stage-story.js';
import { FALSE, GOOD, lampOf, program, scripted, SKETCH, staging, TOLD, WITH_OIL_LAMP } from './stage-story.fixture.js';

/** Three answers in a row that nobody can read. */
const unreadable = (step: string) => ({ [step]: '-', [`${step}-mended`]: '-', [`${step}-mended-again`]: '-' });
/** The second picture as something else. */
const mend = (shot: string) =>
  JSON.stringify({
    stages: {
      0: {
        beats: [
          { p: 'p1', shot: 'alone', main: 'lamp' },
          { p: 'p2', shot, main: 'lamp', now: { lamp: 'dark' } },
        ],
      },
    },
  });

describe('a story that has all its pictures', () => {
  it('keeps them when the check of a later round cannot be read, and goes on', async () => {
    const { ask, eyes, asked } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'pictures-seen-1': mend('alone'),
      ...unreadable('right-1'),
      ...unreadable('right-1-strict'),
      'pictures-seen-2': mend('close'),
      'right-2': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ beats: [{ shot: 'alone' }, { shot: 'close' }] }] },
      verdicts: { p1: { verdict: 'good' }, p2: { verdict: 'good' } },
    });
    expect(asked).toContain('pictures-seen-2');
  });

  it('keeps them when no question is left in the middle of a round', async () => {
    const { ask, eyes } = scripted({
      pictures: staging('lamp', 'dark'),
      'right-0': FALSE,
      'pictures-seen-1': mend('alone'),
    });
    let left = 150;
    const bound: typeof ask = (step, request) => {
      if (!step.startsWith('right-1')) return ask(step, request);
      left = 0;
      return Promise.reject(new BoundReached());
    };
    expect(await stageStory(bound, { ...eyes, questionsLeft: () => left }, TOLD)).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ beats: [{ shot: 'alone' }, { shot: 'in-hand' }] }] },
      verdicts: { p2: { verdict: 'false' } },
    });
  });

  it('keeps a sketch when the check of its repair cannot be read', async () => {
    const { ask, eyes } = scripted({
      pictures: SKETCH,
      'sketch-first-p1': program(60),
      'right-sketch-first-p1-0': FALSE,
      'sketch-first-p1-seen-1': program(80),
      ...unreadable('right-sketch-first-p1-1'),
      'sketch-first-p1-seen-2': program(100),
      'right-sketch-first-p1-2': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', verdicts: { p2: { verdict: 'good' } } });
  });
});

describe('a sketch that is drawn again because a third one takes its room', () => {
  /** Two of these have room in a story, and three do not. */
  const HEAVY = `function draw(ctx) {
    ctx.fillStyle = '#FFD83A';
    for (let k = 0; k < 42; k += 1) {
      ctx.beginPath(); ctx.moveTo(100, 100);
      for (let i = 0; i < 190; i += 1) ctx.lineTo(100 + i, i % 2 === 0 ? 110 + (i % 7) : 290 - k);
      ctx.closePath(); ctx.fill();
    }
  }`;
  const LIGHT = program(80).replace(
    "ctx.fillStyle = '#FFD83A'; ",
    "ctx.fillStyle = '#FFD83A'; ctx.fillRect(130, 200, 40, 60); ",
  );
  const sketch = (p: string) => ({
    kind: 'sketch',
    sheet: 'night',
    words: `the lamp of ${p}`,
    thread: true,
    beats: [{ p, shows: `The flame of ${p}.` }],
  });
  const verdict = (id: string, said: string) => JSON.stringify({ [id]: { verdict: said, why: 'It is thin.', do: '' } });
  const lamp = { kind: 'scene', place: 'study', light: 'night', things: { lamp: { is: 'lamp' } } };
  const story = {
    ...TOLD.story,
    paragraphs: ['One flame.', 'Two flames.', 'A dark lamp.'].map((text) => ({
      text,
      strong: [],
      cites: [],
      see: text,
    })),
  };

  it('has the verdict of its new drawing', async () => {
    const drawn = (round: string, p: string, code: string, said: string) => ({
      [`sketch-${round}-${p}`]: code,
      [`right-sketch-${round}-${p}-0`]: verdict('p1', said),
    });
    const { ask, eyes } = scripted({
      pictures: JSON.stringify({
        thread: 'lamp',
        stages: [sketch('p1'), sketch('p2'), { ...lamp, beats: [{ p: 'p3', shot: 'alone', main: 'lamp' }] }],
      }),
      ...drawn('first', 'p1', HEAVY, 'good'),
      ...drawn('first', 'p2', HEAVY, 'good'),
      'right-0': verdict('p3', 'false'),
      'pictures-seen-1': JSON.stringify({ stages: { 2: sketch('p3') } }),
      ...drawn('1', 'p1', LIGHT, 'weak'),
      ...drawn('1', 'p2', LIGHT, 'good'),
      ...drawn('1', 'p3', LIGHT, 'good'),
    });
    expect(await stageStory(ask, eyes, { ...TOLD, story })).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ kind: 'sketch' }, { kind: 'sketch' }, { kind: 'sketch' }] },
      verdicts: { p1: { verdict: 'weak' }, p2: { verdict: 'good' }, p3: { verdict: 'good' } },
    });
  });
});

describe('something that nobody could check', () => {
  it('is a thing that has to leave the story, and not the end of the story', async () => {
    const { ask, eyes, requests } = scripted({
      pictures: WITH_OIL_LAMP,
      'thing-oil-lamp': lampOf(100),
      'pictures-without': staging('lamp', 'dark'),
      'right-0': GOOD,
    });
    const blind = { ...eyes, look: () => Promise.resolve('I cannot see any pictures.') };
    expect(await stageStory(ask, blind, TOLD)).toMatchObject({ kind: 'staged' });
    expect(requests.get('pictures-without')).toContain('nobody could say');
  });

  it('is a sketch that has to leave the story, and not the end of the story', async () => {
    const { ask, eyes, requests } = scripted({
      pictures: SKETCH,
      'sketch-first-p1': program(60),
      ...unreadable('right-sketch-first-p1-0'),
      'pictures-without': staging('lamp', 'dark'),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged' });
    expect(requests.get('pictures-without')).toContain('nobody could say');
  });
});

describe('the first pictures of a story whose words are proven', () => {
  const STILL = JSON.stringify({
    thread: 'lamp',
    stages: [
      {
        kind: 'scene',
        place: 'study',
        light: 'night',
        things: { lamp: { is: 'lamp' } },
        beats: ['p1', 'p2'].map((p) => ({ p, shot: 'alone', main: 'lamp' })),
      },
    ],
  });
  const REPAIRS = ['mended', 'mended-again', 'mended-third', 'mended-last'].map((again) => `pictures-${again}`);

  it('may show one picture twice when nothing else comes of four repairs, and the second one counts as weak', async () => {
    const { ask, eyes, asked, requests } = scripted({
      pictures: STILL,
      ...Object.fromEntries(REPAIRS.map((step) => [step, '{}'])),
      'right-0': GOOD,
    });
    const made = await stageStory(ask, eyes, TOLD);
    if (made.kind === 'failed') throw new Error(made.step);
    expect(asked.slice(0, 5)).toEqual(['pictures', ...REPAIRS]);
    expect(requests.get('pictures-mended-last')).toContain('every page has a picture of its own');
    expect(withRepeats(made.staging, made.verdicts)).toMatchObject({
      p1: { verdict: 'good' },
      p2: { verdict: 'weak' },
    });
  });

  /** The second picture closer, sent as nothing but what changed. */
  const CLOSER = mend('close');
  const nobody = JSON.stringify({
    stages: {
      0: {
        beats: [
          { p: 'p1', shot: 'alone', main: 'lamp' },
          { p: 'p2', shot: 'alone', main: 'nobody' },
        ],
      },
    },
  });
  const repaired = async (...answers: readonly string[]) => {
    const { ask, eyes, asked, requests } = scripted({
      pictures: STILL,
      ...Object.fromEntries(REPAIRS.map((step, at) => [step, answers[at] ?? '{}'])),
      'right-0': GOOD,
    });
    return { made: await stageStory(ask, eyes, TOLD), asked, requests };
  };

  it('take a repair that says only what changed, also after one that nobody could read', async () => {
    const { made, asked, requests } = await repaired('', CLOSER);
    expect(made).toMatchObject({ staging: { stages: [{ beats: [{ shot: 'alone' }, { shot: 'close' }] }] } });
    expect(asked.slice(0, 4)).toEqual(['pictures', ...REPAIRS.slice(0, 2), 'right-0']);
    // The one that is no answer is dropped, and the same is asked once more.
    expect(requests.get('pictures-mended-again')).toBe(requests.get('pictures-mended'));
  });

  it.each([
    ['cannot be read', ''],
    ['breaks something else', nobody],
  ])('are the ones that could be drawn, when the last repair %s', async (_, last) => {
    const { made } = await repaired('{}', '{}', '{}', last);
    expect(made).toMatchObject({ kind: 'staged', staging: { stages: [{ beats: [{ p: 'p1' }, { p: 'p2' }] }] } });
  });

  it('may leave out a year, which nothing but the check of it needs', async () => {
    const story = { ...TOLD.story, title: 'The lamp of 1900' };
    const { ask, eyes, requests } = scripted({
      pictures: staging('lamp', 'dark'),
      ...Object.fromEntries(REPAIRS.map((step) => [step, '{}'])),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, { ...TOLD, story })).toMatchObject({ kind: 'staged' });
    expect(requests.get('pictures-mended-last')).toContain('say in which "year" it plays');
  });
});
