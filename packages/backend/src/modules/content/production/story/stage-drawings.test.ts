import { describe, expect, it } from 'vitest';
import type { Eyes } from './look-at-pictures.js';
import { stageStory } from './stage-story.js';
import { TOLD, staging, SKETCH, program, WITH_OIL_LAMP, lampOf, GOOD, FALSE, scripted } from './stage-story.fixture.js';

describe('what a model draws for a story', () => {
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
            jpeg: '',
            drawing: stage.kind === 'sketch' ? JSON.stringify(stage.drawing) : p,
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
});
