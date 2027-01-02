import type { Staging } from '@knowscroll/scroll-model/stage';
import type { Ask } from './ask.js';
import type { ToldStory } from './make-story.js';
import type { Eyes } from './look-at-pictures.js';
import { Recorded, recordProgram } from './sketch/record-program.js';

/** A story of two pages, the answers a model could give about its pictures, and a model that gives them from a script. */
export const TOLD: ToldStory = {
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
export const staging = (first: string, last: string): string =>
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
export const SKETCH = JSON.stringify({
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
export const program = (high: number): string => `function draw(ctx, u) {
  ctx.fillStyle = '#14120D'; ctx.fillRect(120, 280, 170, 30); ctx.fillRect(120, 60, 170, 20);
  ctx.fillStyle = '#FFD83A'; ctx.fillRect(196, 280 - [${String(high)}, 4][u], 20, [${String(high)}, 4][u]);
}`;
/** The same lamp, and beside it one that the library lacks. */
export const WITH_OIL_LAMP = (() => {
  const { stages, ...rest } = JSON.parse(staging('lamp', 'dark')) as { stages: object[] };
  return JSON.stringify({
    ...rest,
    make: { 'oil-lamp': { words: 'an oil lamp', height: 14, rest: 'table' } },
    stages: [{ ...stages[0], things: { lamp: { is: 'lamp' }, old: { drawn: 'oil-lamp' } } }],
  });
})();
export const lampOf = (high: number): string =>
  `function draw(ctx) { ctx.fillRect(100, 300 - ${String(high)}, 40, ${String(high)}); ctx.fillRect(80, 300, 80, 20); ctx.fillRect(110, 40, 20, 10); }`;
export const GOOD = '{"p1":{"verdict":"good"},"p2":{"verdict":"good"}}';
export const FALSE = '{"p1":{"verdict":"good"},"p2":{"verdict":"false","why":"The lamp burns.","do":"A dark lamp."}}';

/** Answers from a script, and draws each beat as the words of its beat, so that a changed beat is a changed picture. */
export function scripted(replies: Readonly<Record<string, string>>) {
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
    questionsLeft: () => 150,
    draw: ({ stages }: Staging) =>
      Promise.resolve(
        stages.flatMap((stage) =>
          stage.beats.map((beat) => ({ paragraph: beat.p, jpeg: '', drawing: JSON.stringify(beat) })),
        ),
      ),
    look: (step, { stills }) => {
      asked.push(step);
      return Promise.resolve(stills.map(({ paragraph }) => `${paragraph} | a lamp | nothing`).join('\n'));
    },
    record: (order) => Promise.resolve(Recorded.parse(recordProgram(order))),
  };
  return { ask, eyes, asked, requests };
}
