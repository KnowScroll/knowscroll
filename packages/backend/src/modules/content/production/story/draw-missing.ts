import { STAGE_LANGUAGE_VERSION, type Drawing, type PlaceName, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Ask, type Unfinished } from './ask.js';
import { lookAt, type Eyes } from './look-at-pictures.js';
import { arePublishable } from './picture-check.js';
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
  stages: [
    {
      kind: 'scene',
      place: SHOWROOM[drawing.rest],
      light: 'day',
      weather: 'clear',
      things: { thing: { drawn: drawing.id } },
      beats: [{ p: 'p1', shot: 'alone', main: 'thing' }],
    },
  ],
  drawings: [drawing],
});

/** Draws one thing, and shows it to somebody who was not told what it is. Drawn again at most twice; the last one stays. */
async function drawThing(
  ask: Ask,
  eyes: Eyes,
  name: string,
  asked: ThingToMake,
): Promise<{ readonly kind: 'thing'; readonly drawing: Drawing } | Unfinished> {
  const what: StageWriterInput = {
    title: 'One thing',
    paragraphs: [{ id: 'p1', text: `This is ${asked.thing.words}.`, quote: false }],
    thread: { object: '', opens: '', closes: '' },
  };
  const make = (step: string, request = askForThing(asked)) =>
    askOnce(ask, {
      name: step,
      request,
      read: (reply) => readThing(reply, asked),
      mend: (reply, faults) => askToMendThing(asked, reply, faults),
    });
  let made = await make(`thing-${name}`);
  if (!made.result.ok) return failed(`thing-${name}`, made.result.faults);
  let drawing = made.result.value;
  for (const round of ['1', '2']) {
    const { seen, verdicts } = await lookAt(ask, eyes, what, alone(drawing), `${name}-${round}`, null);
    if (arePublishable(verdicts)) break;
    const problem = `Somebody who was not told what it is saw: "${seen.p1?.see ?? ''}" ${verdicts.p1?.why ?? ''} Draw what makes it itself, larger and simpler.`;
    const again = await make(
      `thing-${name}-seen-${round}`,
      askToMendThing(asked, made.answer, [{ at: 'strokes', problem }]),
    );
    if (!again.result.ok) break;
    made = again;
    drawing = again.result.value;
  }
  return { kind: 'thing', drawing };
}

/** Draws what the staging wants and nobody has drawn yet. */
export async function drawMissing(
  ask: Ask,
  eyes: Eyes,
  { staging, wanted }: WrittenStaging,
  known: readonly Drawing[],
): Promise<{ readonly kind: 'drawn'; readonly staging: Staging } | Unfinished> {
  const drawings: Drawing[] = [];
  for (const [name, thing] of Object.entries(wanted)) {
    const id = `${name}.v1`;
    // The same name with other words is another thing.
    const before = known.find((drawing) => drawing.id === id && drawing.words === thing.words);
    const thread = staging.stages.some((stage) => stage.kind === 'scene' && isDrawn(stage.things[staging.thread], id));
    const made = before === undefined ? await drawThing(ask, eyes, name, { id, thing, thread }) : null;
    if (made?.kind === 'failed') return made;
    const drawing = made?.drawing ?? before;
    if (drawing !== undefined) drawings.push(drawing);
  }
  return { kind: 'drawn', staging: { ...staging, drawings } };
}
const isDrawn = (thing: object | undefined, id: string): boolean =>
  thing !== undefined && 'drawn' in thing && thing.drawn === id;
