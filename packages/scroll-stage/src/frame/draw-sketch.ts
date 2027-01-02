import {
  pastTheSides,
  STAGE_WIDTH,
  wordWidth,
  type PlacedWords,
  type SketchFrame,
} from '@knowscroll/scroll-model/stage';
import { inkMark } from '../pen/ink-mark.js';
import { shape, type Spot } from '../pen/marks.js';
import { seedOf } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER } from '../pen/tones.js';
import { drawWords } from './draw-words.js';
import { drawSheet, drawTitlePaper, SHEETS, sizeUnderTitle } from './sheet.js';
import type { FrameView } from './view.js';

/** What lies outside the picture needs no cuts. */
const IN_PICTURE = { left: 0, right: STAGE_WIDTH, top: -STAGE_WIDTH, bottom: 0 } as const;

/** A name this far under the title of a cover does not touch it. */
const NAME_ROOM = 24;

const HALF_WAY = STAGE_WIDTH / 2;
/** Half the height of the small sheet, for a word of size 1. */
const NAME_SHEET = 12 / 17;

/** A word on a small sheet of paper, so that it reads on any drawing. */
export function drawName(pen: Pen, name: PlacedWords): void {
  const half = (wordWidth(name.text) * name.size) / 2 + 9;
  const middle = name.y - name.size * 0.35;
  const tall = name.size * NAME_SHEET;
  const sheet = (grow: number): readonly Spot[] => [
    [name.x - half - grow, middle - tall - grow],
    [name.x + half + grow, middle - tall - grow],
    [name.x + half + grow, middle + tall + grow],
    [name.x - half - grow, middle + tall + grow],
  ];
  pen.save();
  pen.fade(name.alpha);
  shape(pen, sheet(1.8), INK, 0.5, seedOf(name.text));
  shape(pen, sheet(0), PAPER, 0.4, seedOf(name.text) + 1);
  pen.restore();
  drawWords(pen, name, INK);
}

export function drawSketch(pen: Pen, frame: SketchFrame, view: FrameView): void {
  const sheet = SHEETS[frame.sheet];
  drawSheet(pen, sheet, view);
  drawWords(pen, frame.number, sheet.number);
  const size = sizeUnderTitle(frame.height, frame.titled, view);
  pen.save();
  pen.translate(HALF_WAY * (1 - size), 0);
  pen.scale(size);
  for (const mark of frame.marks) inkMark(pen, { ...mark, paths: pastTheSides(mark.paths, size) }, IN_PICTURE);
  pen.restore();
  drawTitlePaper(pen, sheet.wash, frame.titled, view);
  const under = frame.titled === 0 || view.titleEnds === null ? Infinity : view.titleEnds - NAME_ROOM;
  for (const { x, y, ...name } of frame.names)
    if (-y * size < under)
      drawName(pen, { ...name, x: HALF_WAY + (x - HALF_WAY) * size, y: y * size, size: name.size * size });
}
