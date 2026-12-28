import { shapeFaults, type Fault } from '@knowscroll/scroll-model/admission';
import { boundsOf, Drawing, TONES, type Stroke } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { faultLines, readJsonReply, type StepRequest, type StepResult } from './step.js';
import type { WantedThing } from './stage-writer.js';

/** Draws one thing that the library lacks. It is looked at, kept under an id and a version, and used again by the next story. */
export const THING_MAKER_VERSION = 'thing-maker.v1';

/** A drawing that uses less than this much of its sheet, in width and in height, was drawn small in a corner. */
const LEAST_REACH = 70;
const Reply = z.strictObject({ strokes: Drawing.shape.strokes });

export interface ThingToMake {
  readonly id: string;
  readonly thing: WantedThing;
  /** It is the one yellow thing of its story. */
  readonly thread: boolean;
}

const RULES = `You draw one object for a picture book cut in linoleum: solid black shapes that are known at once by their outline, with a few pale lines cut into them. You draw it large on a square sheet, 0 to 100 from left to right and 0 to 100 from top to bottom. It stands on the line y = 100, or hangs in the middle if it floats or flies. It fills the sheet in its longer direction.

STROKES, laid one over the other, the first at the back:
{"draw": "shape", "points": [[x,y],...], "tone": "ink"} a closed outline with straight edges
{"draw": "smooth", "points": [[x,y],...], "tone": "ink"} a closed outline with round edges
{"draw": "circle", "at": [x,y], "r": 8, "tone": "ink"}
{"draw": "ring", "at": [x,y], "r": 20, "width": 4, "tone": "ink"}
{"draw": "bar", "from": [x,y], "to": [x,y], "width": 6, "tone": "ink"}
{"draw": "line", "points": [[x,y],...], "width": 3, "tone": "ink"} a bent line, for wire, rope or a pipe
{"draw": "cut", "from": [x,y], "to": [x,y]} a thin pale line carved into black
Tones: ${TONES.join(', ')}.

HOW TO DRAW IT WELL
- First think of the outline: what makes this object itself and nothing else, seen from its best side.
- 5 to 16 strokes. Large ones first, then the parts that make it known, then two to five cuts for light.
- The parts touch. Nothing floats beside the object, and there is no ground, no shadow, no lettering.
- Mostly ink. "pale" for openings and faces of things, "mid" for a second plane.

Answer with one JSON object and nothing else: {"strokes": [...]}`;

const threadRule = (thread: boolean): string =>
  thread
    ? 'It is the one yellow thing of the story: give the part that matters most the tone "thread", or all of it if it is small.'
    : 'Do not use the tone "thread".';

export const askForThing = ({ thing, thread }: ThingToMake): StepRequest => ({
  system: RULES,
  user: `Draw ${thing.words}. It ${{ ground: 'stands on the ground', water: 'floats on water', table: 'lies on a table', air: 'is in the air' }[thing.rest]}. ${threadRule(thread)}`,
});

export function askToMendThing(wanted: ThingToMake, before: string, faults: readonly Fault[]): StepRequest {
  const first = askForThing(wanted);
  return {
    system: first.system,
    user: `${first.user}\n\nYOUR ANSWER\n${before}\n\nWHAT IS WRONG WITH IT\n${faultLines(faults)}\n\nSend the whole object again.`,
  };
}

const isYellow = (stroke: Stroke): boolean => 'tone' in stroke && stroke.tone === 'thread';

export function readThing(reply: string, { id, thing, thread }: ThingToMake): StepResult<Drawing> {
  const json = readJsonReply(reply);
  if (!json.ok) return json;
  const parsed = Reply.safeParse(json.value);
  if (!parsed.success) return { ok: false, faults: shapeFaults(parsed.error.issues) };
  const { strokes } = parsed.data;
  const { left, right, top, bottom } = boundsOf(strokes);
  const reach = Math.max(right - left, bottom - top);
  if (reach < LEAST_REACH)
    return {
      ok: false,
      faults: [{ at: 'strokes', problem: `it fills only ${String(Math.round(reach))} of 100; draw it larger` }],
    };
  if (strokes.some(isYellow) !== thread) return { ok: false, faults: [{ at: 'strokes', problem: threadRule(thread) }] };
  return { ok: true, value: { id, ...thing, strokes } };
}
