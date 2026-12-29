import type { Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { MANCHESTER_PARTS } from '../../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { readPictures } from './stage-writer.js';
import type { Ask } from './ask.js';
import type { ToldStory } from './make-story.js';
import type { Eyes } from './look-at-pictures.js';
import { Recorded, recordProgram } from './sketch/record-program.js';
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
      { text: 'The lamp burns.', strong: [], cites: [], see: 'A burning lamp.' },
      { text: 'Then it goes dark.', strong: [], cites: [], see: 'A dark lamp.' },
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
const SKETCH = JSON.stringify({
  thread: 'lamp',
  stages: [
    {
      kind: 'sketch',
      sheet: 'night',
      words: 'a lamp, cut open',
      thread: true,
      beats: [
        { p: 'p1', shows: 'The flame burns behind the glass.' },
        { p: 'p2', shows: 'There is no flame behind the glass.' },
      ],
    },
  ],
});
/** A lamp with a flame this high, which goes out. */
const program = (high: number): string => `function draw(ctx, u) {
  ctx.fillStyle = '#14120D'; ctx.fillRect(120, 280, 170, 30); ctx.fillRect(120, 60, 170, 20);
  ctx.fillStyle = '#FFD83A'; ctx.fillRect(196, 280 - [${String(high)}, 4][u], 20, [${String(high)}, 4][u]);
}`;
/** The same lamp, and beside it one that the library lacks. */
const WITH_OIL_LAMP = (() => {
  const { stages, ...rest } = JSON.parse(staging('lamp', 'dark')) as { stages: object[] };
  return JSON.stringify({
    ...rest,
    make: { 'oil-lamp': { words: 'an oil lamp', height: 14, rest: 'table' } },
    stages: [{ ...stages[0], things: { lamp: { is: 'lamp' }, old: { drawn: 'oil-lamp' } } }],
  });
})();
const lampOf = (high: number): string =>
  `function draw(ctx) { ctx.fillRect(100, 300 - ${String(high)}, 40, ${String(high)}); ctx.fillRect(80, 300, 80, 20); ctx.fillRect(110, 40, 20, 10); }`;
const GOOD = '{"p1":{"verdict":"good"},"p2":{"verdict":"good"}}';
const FALSE = '{"p1":{"verdict":"good"},"p2":{"verdict":"false","why":"The lamp burns.","do":"A dark lamp."}}';

/** Answers from a script, and draws each beat as the words of its beat, so that a changed beat is a changed picture. */
function scripted(replies: Readonly<Record<string, string>>) {
  const asked: string[] = [];
  const requests = new Map<string, string>();
  const ask: Ask = (step, { user }) => {
    // The strict reader agrees with the other one where the script does not give it a verdict of its own.
    const agreed = step.endsWith('-strict') ? replies[step.slice(0, -'-strict'.length)] : undefined;
    if (agreed === undefined) asked.push(step);
    requests.set(step, user);
    const reply = replies[step] ?? agreed;
    return reply === undefined ? Promise.reject(new Error(`nobody expected ${step}`)) : Promise.resolve(reply);
  };
  const eyes: Eyes = {
    draw: ({ stages }: Staging) =>
      Promise.resolve(
        stages.flatMap((stage) => stage.beats.map((beat) => ({ paragraph: beat.p, jpeg: JSON.stringify(beat) }))),
      ),
    look: (step, { stills }) => {
      asked.push(step);
      return Promise.resolve(stills.map(({ paragraph }) => `${paragraph} | a lamp | nothing`).join('\n'));
    },
    record: (order) => Promise.resolve(Recorded.parse(recordProgram(order))),
  };
  return { ask, eyes, asked, requests };
}

describe('the approved story', () => {
  it('passes every rule for pictures as it is, so a new rule that refuses it is seen here first', () => {
    const { title, staging: approved, paragraphs } = MANCHESTER_PARTS;
    const input = {
      title,
      pages: paragraphs.map(({ id, text, kind }) => ({ id, text, more: [], see: text, quote: kind === 'quote' })),
      thread: { object: 'the strongbox', opens: 'It leaves.', closes: 'It stays.' },
    };
    expect(readPictures(JSON.stringify({ thread: approved.thread, stages: approved.stages }), input)).toMatchObject({
      ok: true,
    });
  });
});

describe('staging a story', () => {
  it('asks for one picture for a page', async () => {
    const { story, plan } = TOLD;
    const stays = { text: 'It has burned all night.', strong: [], cites: [], see: 'the same' };
    const told = { plan, story: { ...story, paragraphs: [...story.paragraphs.slice(0, 1), stays] } };
    const one = JSON.parse(staging('lamp', 'dark')) as { stages: { beats: object[] }[] };
    one.stages[0]?.beats.splice(1);
    const { ask, eyes, requests } = scripted({ pictures: JSON.stringify(one), 'right-0': '{"p1":{"verdict":"good"}}' });
    expect(await stageStory(ask, eyes, told)).toMatchObject({
      staging: { stages: [{ beats: [{ p: 'p1', shot: 'alone' }] }] },
    });
    expect(requests.get('pictures')).toContain('under the same picture: It has burned all night.');
  });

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

  it('draws a sketch again until its program is right, and has no picture judged twice', async () => {
    const { ask, eyes, asked, requests } = scripted({
      pictures: SKETCH,
      'sketch-first-p1': program(30),
      'right-sketch-first-p1-0': FALSE,
      'sketch-first-p1-seen-1': program(120),
      'right-sketch-first-p1-1': GOOD,
    });
    // The whole drawing is seen here, not the words of the beat.
    const draw: Eyes['draw'] = ({ stages }) =>
      Promise.resolve(
        stages.flatMap((stage) =>
          stage.beats.map(({ p }) => ({
            paragraph: p,
            jpeg: stage.kind === 'sketch' ? JSON.stringify(stage.drawing) : p,
          })),
        ),
      );
    expect(await stageStory(ask, { ...eyes, draw }, TOLD)).toMatchObject({
      kind: 'staged',
      verdicts: { p1: { verdict: 'good' }, p2: { verdict: 'good' } },
    });
    expect(requests.get('right-sketch-first-p1-0')).toContain('p2 (u = 1): Then it goes dark.');
    expect(requests.get('right-sketch-first-p1-0')).toContain(program(30));
    expect(requests.get('sketch-first-p1-seen-1')).toContain('- u = 1: false. The lamp burns.');
    expect(asked.filter((step) => step.startsWith('seen-'))).toEqual([]);
    expect(asked).not.toContain('right-0');
  });

  it('shows a sketch the program of the one before it, so that the lamp stays the same lamp', async () => {
    const { stages, ...rest } = JSON.parse(SKETCH) as { stages: [{ beats: object[] }] };
    const [stage] = stages;
    const { ask, eyes, requests } = scripted({
      pictures: JSON.stringify({ ...rest, stages: stage.beats.map((beat) => ({ ...stage, beats: [beat] })) }),
      'sketch-first-p1': program(30),
      'right-sketch-first-p1-0': '{"p1":{"verdict":"good"}}',
      'sketch-first-p2': program(120),
      'right-sketch-first-p2-0': '{"p1":{"verdict":"good"}}',
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged' });
    expect(requests.get('sketch-first-p1')).not.toContain('THE SKETCH BEFORE');
    expect(requests.get('sketch-first-p2')).toContain(program(30));
  });

  it('tells the story without a sketch that nobody can draw', async () => {
    const { ask, eyes } = scripted({
      pictures: SKETCH,
      'sketch-first-p1': 'I cannot.',
      'sketch-first-p1-mended': 'I cannot.',
      'sketch-first-p1-mended-again': 'I cannot.',
      'pictures-without': JSON.stringify({
        stages: (JSON.parse(staging('lamp', 'dark')) as { stages: object[] }).stages,
      }),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      kind: 'staged',
      staging: { stages: [{ kind: 'scene' }] },
    });
  });

  it('looks at a thing it had to draw before the thing goes into a picture', async () => {
    const { ask, eyes, asked } = scripted({
      pictures: WITH_OIL_LAMP,
      'thing-oil-lamp': lampOf(20),
      'right-oil-lamp-1': '{"p1":{"verdict":"unreadable","why":"It is a wheel.","do":""}}',
      'thing-oil-lamp-seen-1': lampOf(200),
      'right-oil-lamp-2': '{"p1":{"verdict":"good"}}',
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({
      staging: {
        drawings: [{ id: 'oil-lamp.v1', marks: [{ paths: [[200, 200, 280, 200, 280, 600, 200, 600]] }, {}, {}] }],
      },
    });
    expect(asked).toContain('seen-oil-lamp-1-0');
  });

  it('takes an answer with other names, and asks again when a picture was left out', async () => {
    const { ask, eyes, requests } = scripted({
      pictures: WITH_OIL_LAMP,
      'thing-oil-lamp': lampOf(200),
      'right-oil-lamp-1': '{"p1":{"verdict":"good"}}',
      'right-0': GOOD,
    });
    const steps: string[] = [];
    const look: Eyes['look'] = (step) => {
      steps.push(step);
      const all = ['Picture p1 | a lamp | nothing', '- p2 | a hand | the thing in it'];
      return Promise.resolve(all.slice(0, steps.length - 1).join('\n'));
    };
    expect(await stageStory(ask, { ...eyes, look }, TOLD)).toMatchObject({ kind: 'staged' });
    expect(steps).toEqual(['seen-oil-lamp-1-0', 'seen-oil-lamp-1-0-again', 'seen-0-0']);
    expect(requests.get('right-0')).toContain('seen: a hand UNCLEAR: the thing in it');
  });

  it('tells the story without a thing that nobody recognises after three drawings', async () => {
    const wants = JSON.parse(staging('lamp', 'dark')) as { stages: { things: object }[] };
    const written = JSON.stringify({
      ...wants,
      make: { lift: { words: 'a lift', height: 60, rest: 'ground' } },
      stages: [{ ...wants.stages[0], things: { lamp: { is: 'lamp' }, cab: { drawn: 'lift' } } }],
    });
    const drawn =
      'function draw(ctx) { ctx.fillRect(90, 20, 10, 300); ctx.fillRect(300, 20, 10, 300); ctx.fillRect(120, 90, 160, 90); }';
    const unlike = '{"p1":{"verdict":"unreadable","why":"It is a gallows.","do":""}}';
    const { ask, eyes, asked } = scripted({
      pictures: written,
      'thing-lift': drawn,
      'right-lift-1': unlike,
      'thing-lift-seen-1': drawn,
      'right-lift-2': unlike,
      'thing-lift-seen-2': drawn,
      'right-lift-3': unlike,
      'pictures-without': JSON.stringify({ stages: { 0: { things: { lamp: { is: 'lamp' } } } } }),
      'right-0': GOOD,
    });
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', staging: { drawings: [] } });
    expect(asked.slice(-2)).toEqual(['pictures-without', 'right-0']);
  });

  it('tells the story without a thing that nobody can draw, and gives up only when it cannot', async () => {
    const answers = {
      pictures: WITH_OIL_LAMP,
      'thing-oil-lamp': 'I cannot.',
      'thing-oil-lamp-mended': 'I cannot.',
      'thing-oil-lamp-mended-again': 'I cannot.',
      'right-0': GOOD,
    };
    const without = { ...answers, 'pictures-without': staging('lamp', 'dark') };
    const { ask, eyes, requests } = scripted(without);
    expect(await stageStory(ask, eyes, TOLD)).toMatchObject({ kind: 'staged', staging: { drawings: [] } });
    expect(requests.get('pictures-without')).toContain('nobody could draw it');
    const stuck = scripted({ ...answers, 'pictures-without': WITH_OIL_LAMP });
    expect(await stageStory(stuck.ask, stuck.eyes, TOLD)).toMatchObject({ kind: 'failed', step: 'drawings' });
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
