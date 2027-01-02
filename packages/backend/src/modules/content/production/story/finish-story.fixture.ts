import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import type { Ask } from './ask.js';
import type { StoryResearch, ToldStory } from './make-story.js';
import { pagesOf } from './pages.js';
import type { StagedPages } from './stage-story.js';
import type { WrittenStory } from './story-writer.js';

export const research: StoryResearch = {
  brief: 'Three keepers',
  passages: [{ handle: 'e1', text: 'The lamp was dark.', claimId: 'c1', pageId: 'page-1' }],
  pages: [{ url: 'https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse' }],
};
const LETTERS = 'bdfgklmnprst';
/** Thirty words that no other paragraph has. */
export const filler = (index: number): string =>
  `${Array.from({ length: 30 }, (_, at) => `${LETTERS[index] ?? ''}a${LETTERS[at % 12] ?? ''}o`).join(' ')}.`;
export const told = (index: number, text = filler(index)) => ({
  text,
  strong: [],
  cites: [],
  see: `Room ${String(index)}.`,
});
export const STORY: WrittenStory = {
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came first?'],
  paragraphs: Array.from({ length: 9 }, (_, index) => told(index)),
};
export const TOLD: ToldStory = {
  plan: {
    thread: { object: 'the lamp', opens: 'It burns.', closes: 'It is dark.', cites: ['e1'] },
    beats: [],
    inside: null,
  } as unknown as ToldStory['plan'],
  story: STORY,
};
export const IDS = pagesOf(STORY).map(({ id }) => id);
/** Somebody else beside the lamp on every page, so that no picture is the one before. */
export const LOOKS = ['king', 'queen', 'monk', 'cook', 'boy', 'sailor', 'scientist', 'gentleman', 'lady'] as const;
export const STAGED: StagedPages = {
  staging: {
    language: STAGE_LANGUAGE_VERSION,
    thread: 'lamp',
    colour: 'yellow',
    drawings: [],
    stages: [IDS.slice(0, 5), IDS.slice(5)].map((ids) => ({
      kind: 'scene',
      place: 'study',
      light: 'night',
      weather: 'clear',
      moon: 'none',
      things: {
        lamp: { is: 'lamp', state: 'lit' },
        ...Object.fromEntries(ids.map((p) => [p, { is: 'person', look: LOOKS[IDS.indexOf(p)] }])),
      },
      beats: ids.map((p) => ({ p, shot: 'meet', left: 'lamp', right: p })),
    })) as unknown as Staging['stages'],
  },
  seen: { p4: { see: 'a lamp', unclear: '' } },
  verdicts: {
    ...Object.fromEntries(IDS.map((id) => [id, GOOD()])),
    p5: { verdict: 'false', why: 'It is lit.', do: '' },
  },
  sketched: {},
};
export function GOOD() {
  return { verdict: 'good' as const, why: '', do: '' };
}
/** Room for every question. */
export const MANY = () => 150;
const NOTHING_WRONG = '{"times": [], "who": [], "claims": [], "wrong": []}';

/** The model answers from a script; every sentence is proven but the ones that hold the word "afraid". */
export function scripted(
  fit: object,
  last: (ids: readonly string[], step: string) => object,
  refit: object = { pages: {} },
  mended: object = { paragraphs: {} },
  shorten: object = { pages: {} },
) {
  const asked: string[] = [];
  const requests = new Map<string, string>();
  const ask: Ask = (asking, { user }) => {
    // Both readers of the pictures say the same here.
    const step = asking.replace(/-strict$/u, '');
    if (step === asking) asked.push(step);
    requests.set(step, user);
    if (step === 'fit') return Promise.resolve(JSON.stringify(fit));
    if (step === 'refit') return Promise.resolve(JSON.stringify(refit));
    if (step.startsWith('shorten')) return Promise.resolve(JSON.stringify(shorten));
    if (step.startsWith('expert-')) return Promise.resolve(NOTHING_WRONG);
    if (step.startsWith('mended')) return Promise.resolve(JSON.stringify(mended));
    if (step.startsWith('right-')) {
      const ids = /One verdict for each of: (.*)\./u.exec(user)?.[1]?.split(', ') ?? [];
      return Promise.resolve(JSON.stringify(last(ids, step)));
    }
    const sentences = [...user.matchAll(/^\{"n":(\d+),.*$/gmu)].map(([line, number]) =>
      line.includes('afraid')
        ? { n: Number(number), verdict: 'not-said', words: 'were afraid', problem: 'No passage tells what they felt.' }
        : { n: Number(number), verdict: 'loose' },
    );
    return Promise.resolve(JSON.stringify({ sentences }));
  };
  return { ask, asked, requests };
}
export const beatsIn = ({ stages }: Staging): readonly { readonly p: string }[] =>
  stages.flatMap(({ beats }) => [...beats]);
export const allGood = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, { verdict: 'good' }]));

/** The same pictures, but the seventh shows what the fourth showed. */
export const TWICE: StagedPages = (() => {
  const [first, second] = STAGED.staging.stages;
  if (second?.kind !== 'scene') throw new Error('the second stage is a scene');
  const things = { ...second.things, p4: { is: 'person', look: LOOKS[3] } };
  const beats = second.beats.map((beat) => (beat.p === 'p7' ? { ...beat, right: 'p4' } : beat));
  return {
    ...STAGED,
    staging: { ...STAGED.staging, stages: [first, { ...second, things, beats }] } as unknown as Staging,
  };
})();
