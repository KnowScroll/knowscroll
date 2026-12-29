import { MANCHESTER_PARTS } from '../../../packages/scroll-model/src/scroll/test-support/manchester.js';
import {
  extractResearch,
  type ResearchPage,
} from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import type { LookRequest } from '@knowscroll/backend/modules/content';
import { evidencePassages } from '../../../packages/backend/src/modules/content/production/evidence.js';
import { sentencesOf } from '../../../packages/backend/src/modules/content/production/story/fact-check.js';
import type { FixtureScenario } from './fixture-model-port.js';

/**
 * CI fixtures: a model that makes the approved Manchester story in the steps of `production/story`. It answers from this file, never from a
 * provider, and is told apart by the step that the harness names in the request.
 */
const { title, dek, questions, staging } = MANCHESTER_PARTS;

/** The words of a paragraph in another order: every name and figure stands in the research, and nothing is copied from it. */
const scattered = (text: string): string =>
  `Notes about the town, in no order: ${text.replace(/["“”]/gu, '').split(' ').reverse().join(' ')}`;
const noted = MANCHESTER_PARTS.paragraphs.map((each) => (each.kind === 'quote' ? each.text : scattered(each.text)));
/** The page sets a quotation apart, and the page reader gives it its marks. */
const setApart = MANCHESTER_PARTS.paragraphs.map((each, index) =>
  each.kind === 'quote' ? `<blockquote><p>${each.text}</p></blockquote>` : `<p>${noted[index] ?? ''}</p>`,
);

/** The rest of a long article: nothing of the story is in it. It makes a request as large as the ones a real page makes. */
const REST = Array.from({ length: 200 }, (_, index) =>
  `Paragraph ${index} of the long rest of the page. ${`The archive lists entry ${index} with its shelf, its box and its keeper. `.repeat(4)}`.trim(),
);

export const storyResearchFor = (url: string, characters?: number): ResearchPage =>
  extractResearch(
    `<html><title>CI fixture</title><main>${setApart.join('')}<p>This invented page for ${url} adds nothing.</p>${REST.map((text) => `<p>${text}</p>`).join('')}</main></html>`,
    url,
    '2026-12-01T00:00:00.000Z',
    characters,
  );

/** The passages of the first page that hold the words of a paragraph. Every page has the same, so the handles are right for any recipe. */
const passages = evidencePassages([storyResearchFor('https://spaceplace.nasa.gov/seasons/en/')]);
const citesOf = (index: number): string[] => {
  const words = (noted[index] ?? '').split(' ').filter((word) => word.length > 5 || /\d/u.test(word));
  return passages
    .filter(({ text }) => words.filter((word) => text.includes(word)).length * 2 > words.length)
    .map(({ handle }) => handle)
    .slice(0, 6);
};

/** The approved story has more paragraphs than are asked for now: one repair asks for fewer, gets none, and the story stays as it is. */
const story = {
  title,
  dek,
  questions,
  paragraphs: MANCHESTER_PARTS.paragraphs.map((each, index) =>
    each.kind === 'quote'
      ? { quote: each.text, by: each.by, cites: citesOf(index), see: 'the same' }
      : { text: each.text, strong: each.strong.slice(0, 1), cites: citesOf(index), see: each.text.slice(0, 200) },
  ),
};
const beat = { link: 'but', what: 'The money leaves the town', see: 'a coach on a road', strong: [], cites: ['e1'] };
const plan = {
  follow: 'the money of Manchester',
  wants: 'to stay in the town',
  stake: 'it is robbed on the road',
  beats: [{ ...beat, link: 'open' }, beat, beat, beat, beat, beat],
  // Most recipes of the library ask to be shown how something works, and a plan that leaves it out is sent back.
  inside: {
    beat: 3,
    steps: [
      { text: 'the money goes into the box', cites: ['e1'] },
      { text: 'the box leaves the town', cites: ['e1'] },
    ],
  },
  thread: { object: 'the strongbox', opens: 'It leaves.', closes: 'It stays.', cites: ['e1'] },
  lastLine: 'The money stayed in.',
};
const facts = {
  sentences: sentencesOf({ ...story, paragraphs: story.paragraphs.map((each) => ({ strong: [], ...each })) }).map(
    ({ number }) => ({ n: number, verdict: 'loose' }),
  ),
};
const pictures = { thread: staging.thread, stages: staging.stages };
/**
 * One picture stays weak: that is for the reviewer to know, and holds nothing back. It comes after the quotation, so its words have no
 * paragraph before them that they could join.
 */
const verdicts = Object.fromEntries(
  staging.stages.flatMap((stage) =>
    stage.beats.map(({ p }) => [p, p === 'p12' ? { verdict: 'weak', why: 'Nobody is writing.' } : { verdict: 'good' }]),
  ),
);

/** What the model that programs answers: JavaScript, as it stands. */
export const PROGRAM = `const INK = '#14120D';
function draw(ctx, u) {
  ctx.fillStyle = INK; ctx.fillRect(110, 40, 16, 270); ctx.fillRect(286, 40, 16, 270); ctx.fillRect(128, 80 + 20 * u, 156, 34);
}`;

/** The same pictures, but for one stage that is a sketch of a machine. */
export function answerWithSketch(user: string): FixtureScenario {
  if (stepOf(user) !== 'pictures') return answerOfStory(user);
  const stages = staging.stages.map((stage, index) =>
    index === 1
      ? {
          kind: 'sketch',
          sheet: 'paper',
          words: 'a press, cut open',
          thread: false,
          beats: stage.beats.map(({ p }) => ({ p, shows: `The plate stands at ${p}.` })),
        }
      : stage,
  );
  return { kind: 'success', text: JSON.stringify({ thread: staging.thread, stages }) };
}

/** The same pictures, but beside the coach stands a thing that the library lacks. Only a thing drawn by a model is looked at by the one that sees. */
export function answerWithNewThing(user: string): FixtureScenario {
  if (stepOf(user) !== 'pictures') return answerOfStory(user);
  const [first, ...others] = staging.stages;
  if (first?.kind !== 'scene') throw new Error('the approved story begins with a scene');
  const opening = {
    ...first,
    things: { ...first.things, stone: { drawn: 'milestone' } },
    beats: [{ p: 'p1', shot: 'beside', main: 'money', small: 'stone' }, ...first.beats.slice(1)],
  };
  const make = { milestone: { words: 'a tall milestone', height: 40, rest: 'ground' } };
  return { kind: 'success', text: JSON.stringify({ thread: staging.thread, make, stages: [opening, ...others] }) };
}

const REPLIES: readonly (readonly [begins: string, reply: unknown])[] = [
  ['plan', plan],
  ['draft', story],
  ['edit', story],
  ['mended', { paragraphs: {} }],
  ['facts', facts],
  ['expert-', { times: [], who: [], claims: [], wrong: [] }],
  ['pictures', pictures],
  ['right-', verdicts],
  // Every page fits its picture already.
  ['fit', { pages: {} }],
  ['refit', { pages: {} }],
  ['shorten', { pages: {} }],
];

/** The step a request of the harness is for. */
export const stepOf = (user: string): string => /<context bundle="story:[^":]+:([^"]+)"/u.exec(user)?.[1] ?? '';

export function answerOfStory(user: string): FixtureScenario {
  const step = stepOf(user);
  const reply = REPLIES.find(([begins]) => step.startsWith(begins));
  if (reply === undefined) throw new Error(`the CI story has no answer for the step "${step}"`);
  return { kind: 'success', text: JSON.stringify(reply[1]) };
}

export const seenBy = ({ stills }: Pick<LookRequest, 'stills'>): string =>
  JSON.stringify({ text: stills.map(({ paragraph }) => `${paragraph} | a coach | nothing`).join('\n') });
