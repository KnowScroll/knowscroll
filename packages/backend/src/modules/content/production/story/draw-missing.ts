import type { Fault } from '@knowscroll/scroll-model/admission';
import { STAGE_LANGUAGE_VERSION, type Drawing, type PlaceName, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, orAsBefore, ROOM, type Ask } from './ask.js';
import { lookAt, type Eyes } from './look-at-pictures.js';
import { arePublishable } from './picture-check.js';
import { drawSketches, undrawn, type MadeSketch } from './sketch/draw-sketches.js';
import { CANVAS } from './sketch/record-program.js';
import { programOf } from './sketch/sketch-writer.js';
import type { StoryToShow, WrittenStaging } from './stage-writer.js';
import { askForThing, askToMendThing, readThing, type ThingToMake } from './thing-maker.js';

/** Where a thing is looked at alone: a place that does not say what it is. */
const SHOWROOM: Readonly<Record<Drawing['rest'], PlaceName>> = {
  ground: 'field',
  table: 'room',
  water: 'sea',
  air: 'field',
};
const alone = (drawing: Drawing): Staging => ({
  language: STAGE_LANGUAGE_VERSION,
  thread: 'thing',
  colour: 'yellow',
  stages: [
    {
      kind: 'scene',
      place: SHOWROOM[drawing.rest],
      light: 'day',
      weather: 'clear',
      moon: 'none',
      things: { thing: { drawn: drawing.id } },
      beats: [{ p: 'p1', shot: 'alone', main: 'thing' }],
    },
  ],
  drawings: [drawing],
});

/** A thing the story asked for: its drawing, or null when no program for it could be used. */
export interface MadeThing {
  readonly id: string;
  readonly words: string;
  readonly drawing: Drawing | null;
  /** Why it cannot stay in the story; null when a stranger knew it. */
  readonly problem: string | null;
}

/** Draws one thing, and shows it to somebody who was not told what it is. Drawn again at most twice, and not when few questions are left; the last one stays. */
async function drawThing(ask: Ask, eyes: Eyes, name: string, asked: ThingToMake): Promise<MadeThing> {
  const { id } = asked;
  const { words } = asked.thing;
  const what: StoryToShow = {
    title: 'One thing',
    pages: [{ id: 'p1', text: `This is ${words}.`, see: words, quote: false }],
    thread: { object: '', opens: '', closes: '' },
  };
  const make = (step: string, request = askForThing(asked)) =>
    askOnce(ask, {
      name: step,
      request,
      read: async (reply) =>
        readThing(await eyes.record({ program: programOf(reply), pictures: 1, canvas: CANVAS }), asked),
      mend: (reply, faults) => askToMendThing(asked, reply, faults),
    });
  let made = await make(`thing-${name}`);
  if (!made.result.ok) {
    const why = made.result.faults.map((fault) => fault.problem).join('; ');
    return { id, words, drawing: null, problem: `nobody could draw it (${why})` };
  }
  let drawing = made.result.value;
  let takenFor = '';
  for (const round of ['1', '2', '3']) {
    const looked = await orAsBefore(null, () =>
      lookAt(ask, eyes, what, alone(drawing), `${name}-${round}`, null, ['fair']),
    );
    if (looked === null) return { id, words, drawing, problem: 'nobody could say what it is' };
    const { seen, verdicts } = looked;
    if (arePublishable(verdicts)) return { id, words, drawing, problem: null };
    takenFor = seen.p1?.see ?? '';
    if (round === '3' || eyes.questionsLeft() < ROOM.pictures) break;
    const problem = `Somebody who was not told what it is saw: "${takenFor}" ${verdicts.p1?.why ?? ''} Draw what makes it itself, larger and simpler.`;
    const again = await make(
      `thing-${name}-seen-${round}`,
      askToMendThing(asked, made.answer, [{ at: 'the drawing', problem }]),
    );
    if (!again.result.ok) break;
    made = again;
    drawing = again.result.value;
  }
  const problem = `people take it for: "${takenFor}"`;
  return { id, words, drawing, problem };
}

/** What was drawn for one staging. */
export interface Made {
  readonly things: readonly MadeThing[];
  readonly sketches: readonly MadeSketch[];
}
export const NOTHING_MADE: Made = { things: [], sketches: [] };
export const madeInBoth = (one: Made, other: Made): Made => ({
  things: [...one.things, ...other.things],
  sketches: [...one.sketches, ...other.sketches],
});

/** Draws what the staging wants and nobody has drawn yet. `name` tells this round of drawing from the others. */
export async function drawMissing(
  ask: Ask,
  eyes: Eyes,
  story: StoryToShow,
  { staging, wanted }: WrittenStaging,
  known: Made,
  name: string,
): Promise<{ readonly staging: Staging; readonly made: Made }> {
  const things = await drawThings(ask, eyes, { staging, wanted }, known.things);
  const drawings = things.flatMap(({ drawing }) => (drawing === null ? [] : [drawing]));
  const withThings = { ...staging, drawings };
  const sketches = await drawSketches(ask, eyes, story, withThings, known.sketches, name);
  return { staging: sketches.staging, made: { things, sketches: sketches.made } };
}

async function drawThings(
  ask: Ask,
  eyes: Eyes,
  { staging, wanted }: WrittenStaging,
  known: readonly MadeThing[],
): Promise<readonly MadeThing[]> {
  const made: MadeThing[] = [];
  for (const [name, thing] of Object.entries(wanted)) {
    const id = `${name}.v1`;
    // The same name with other words is another thing.
    const before = known.find((each) => each.id === id && each.words === thing.words);
    const thread = staging.stages.some((stage) => stage.kind === 'scene' && isDrawn(stage.things[staging.thread], id));
    made.push(before ?? (await drawThing(ask, eyes, name, { id, thing, thread })));
  }
  return made;
}

/** A thing that nobody can draw, or that nobody recognises, has to leave the story: it would spoil every picture it stands in. */
const notKnown = (things: readonly MadeThing[]): Fault[] =>
  things.flatMap(({ id, problem }) =>
    problem === null
      ? []
      : [
          {
            at: `make.${id.replace(/\.v1$/u, '')}`,
            problem: `${problem}. Take it out of every picture. Show the same moments with things from the list, or, when the text tells how it works, in a sketch`,
          },
        ],
  );
/** What has to leave the story, or change, before anybody looks at the whole of it. */
export const notUsable = ({ things, sketches }: Made): Fault[] => [...notKnown(things), ...undrawn(sketches)];
export const isWholeDrawn = ({ things, sketches }: Made): boolean =>
  undrawn(sketches).length === 0 && things.every(({ drawing }) => drawing !== null);
const isDrawn = (thing: object | undefined, id: string): boolean =>
  thing !== undefined && 'drawn' in thing && thing.drawn === id;
