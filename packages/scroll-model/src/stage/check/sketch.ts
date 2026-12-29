import type { SketchStage } from '../language.js';
import type { SketchDrawing } from '../sketch.js';
import type { Faults } from './fault.js';
import { saysWords } from './said.js';

const isYellow = ({ marks }: SketchDrawing): boolean => marks.some(({ tone }) => tone === 'thread');

/** What code can know about a drawing: it has every paragraph, its names are words of the text, and yellow means the thread. */
export function checkSketch({ beats, drawing, thread }: SketchStage, whole: string, faults: Faults): void {
  const where = faults.at('drawing');
  const complete = ({ courses }: SketchDrawing['marks'][number]): boolean =>
    courses.length === beats.length &&
    courses.every((course, index) => typeof course !== 'number' || (course < index && Array.isArray(courses[course])));
  where.at('marks').need(drawing.marks.every(complete), 'a mark does not say where it is in every paragraph');
  where.at('names').need(drawing.names.length === beats.length, 'every paragraph needs its list of names');
  for (const { text } of drawing.names.flat())
    where.at('names').need(saysWords(whole, text), `"${text}" is not a word of the text`);
  where
    .at('marks')
    .need(isYellow(drawing) === thread, thread ? 'nothing in it is yellow' : 'only the thread of the story is yellow');
}
