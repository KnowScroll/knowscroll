import type { Fault } from '@knowscroll/scroll-model/admission';
import { STAGE_LANGUAGE_VERSION, type Drawing, type PlaceName, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Ask, type Unfinished } from './ask.js';
import { lookAt, type Eyes } from './look-at-pictures.js';
import { arePublishable } from './picture-check.js';
import { drawSketches, undrawn, type MadeSketch } from './sketch/draw-sketches.js';
import { CANVAS } from './sketch/record-program.js';
import { programOf } from './sketch/sketch-writer.js';
import type { StageWriterInput, WrittenStaging } from './stage-writer.js';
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

/** A thing the model drew, and what a stranger took it for when nobody recognised it. */
export interface MadeThing {
  readonly drawing: Drawing;
  readonly takenFor: string | null;
}

/** Draws one thing, and shows it to somebody who was not told what it is. Drawn again at most twice; the last one stays. */
async function drawThing(
  ask: Ask,
  eyes: Eyes,
  name: string,
  asked: ThingToMake,
): Promise<({ readonly kind: 'thing' } & MadeThing) | Unfinished> {
  const what: StageWriterInput = {
    title: 'One thing',
    paragraphs: [{ id: 'p1', text: `This is ${asked.thing.words}.`, quote: false }],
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
  if (!made.result.ok) return failed(`thing-${name}`, made.result.faults);
  let drawing = made.result.value;
  let takenFor: string | null = null;
  for (const round of ['1', '2', '3']) {
    const { seen, verdicts } = await lookAt(ask, eyes, what, alone(drawing), `${name}-${round}`, null);
    if (arePublishable(verdicts)) return { kind: 'thing', drawing, takenFor: null };
    takenFor = seen.p1?.see ?? '';
    if (round === '3') break;
    const problem = `Somebody who was not told what it is saw: "${takenFor}" ${verdicts.p1?.why ?? ''} Draw what makes it itself, larger and simpler.`;
    const again = await make(
      `thing-${name}-seen-${round}`,
      askToMendThing(asked, made.answer, [{ at: 'the drawing', problem }]),
    );
    if (!again.result.ok) break;
    made = again;
    drawing = again.result.value;
  }
  return { kind: 'thing', drawing, takenFor };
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
  story: StageWriterInput,
  { staging, wanted }: WrittenStaging,
  known: Made,
  name: string,
): Promise<{ readonly kind: 'drawn'; readonly staging: Staging; readonly made: Made } | Unfinished> {
  const things = await drawThings(ask, eyes, { staging, wanted }, known.things);
  if (things.kind === 'failed') return things;
  const withThings = { ...staging, drawings: things.made.map(({ drawing }) => drawing) };
  const sketches = await drawSketches(ask, eyes, story, withThings, known.sketches, name);
  return { kind: 'drawn', staging: sketches.staging, made: { things: things.made, sketches: sketches.made } };
}

async function drawThings(
  ask: Ask,
  eyes: Eyes,
  { staging, wanted }: WrittenStaging,
  known: readonly MadeThing[],
): Promise<{ readonly kind: 'drawn'; readonly made: readonly MadeThing[] } | Unfinished> {
  const made: MadeThing[] = [];
  for (const [name, thing] of Object.entries(wanted)) {
    const id = `${name}.v1`;
    // The same name with other words is another thing.
    const before = known.find(({ drawing }) => drawing.id === id && drawing.words === thing.words);
    const thread = staging.stages.some((stage) => stage.kind === 'scene' && isDrawn(stage.things[staging.thread], id));
    if (before !== undefined) {
      made.push(before);
      continue;
    }
    const now = await drawThing(ask, eyes, name, { id, thing, thread });
    if (now.kind === 'failed') return now;
    made.push({ drawing: now.drawing, takenFor: now.takenFor });
  }
  return { kind: 'drawn', made };
}

/** A thing that nobody recognises after three drawings has to leave the story: it would spoil every picture it stands in. */
const unrecognised = (things: readonly MadeThing[]): Fault[] =>
  things.flatMap(({ drawing, takenFor }) =>
    takenFor === null
      ? []
      : [
          {
            at: `make.${drawing.id.replace(/\.v1$/u, '')}`,
            problem: `it was drawn three times, and people still take it for: "${takenFor}". Take it out of every picture. Show the same moments with things from the list, or, when the text tells how it works, in a sketch`,
          },
        ],
  );
/** What has to leave the story, or change, before anybody looks at the whole of it. */
export const notUsable = ({ things, sketches }: Made): Fault[] => [...unrecognised(things), ...undrawn(sketches)];
export const isWholeDrawn = ({ sketches }: Made): boolean => undrawn(sketches).length === 0;
const isDrawn = (thing: object | undefined, id: string): boolean =>
  thing !== undefined && 'drawn' in thing && thing.drawn === id;
