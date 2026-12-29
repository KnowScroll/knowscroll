import { STAGE_WIDTH, wordWidth, type PlacedWords, type SketchFrame } from '@knowscroll/scroll-model/stage';
import { inkMark } from '../pen/ink-mark.js';
import { shape, type Spot } from '../pen/marks.js';
import { seedOf } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER } from '../pen/tones.js';
import { drawWords } from './draw-words.js';
import { drawSheet, drawTitlePaper, SHEETS } from './sheet.js';
import type { FrameView } from './view.js';

/** What lies outside the picture needs no cuts. */
const IN_PICTURE = { left: 0, right: STAGE_WIDTH, top: -STAGE_WIDTH, bottom: 0 } as const;

/** A name this far under the title of a cover does not touch it. */
const NAME_ROOM = 24;

/** A word on a small sheet of paper, so that it reads on any drawing. */
export function drawName(pen: Pen, name: PlacedWords): void {
  const half = (wordWidth(name.text) * name.size) / 2 + 9;
  const middle = name.y - name.size * 0.35;
  const sheet = (grow: number): readonly Spot[] => [
    [name.x - half - grow, middle - 12 - grow],
    [name.x + half + grow, middle - 12 - grow],
    [name.x + half + grow, middle + 12 + grow],
    [name.x - half - grow, middle + 12 + grow],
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
  for (const mark of frame.marks) inkMark(pen, mark, IN_PICTURE);
  drawTitlePaper(pen, sheet, frame.titled, view);
  const under = frame.titled === 0 || view.titleEnds === null ? Infinity : view.titleEnds - NAME_ROOM;
  for (const name of frame.names) if (-name.y < under) drawName(pen, name);
}
