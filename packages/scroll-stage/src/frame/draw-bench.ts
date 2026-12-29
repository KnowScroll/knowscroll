import { STAGE_WIDTH, wordWidth, type BenchFrame, type BenchPartFrame } from '@knowscroll/scroll-model/stage';
import { cuts, dot, line, shape, type Spot } from '../pen/marks.js';
import { chance, clamp, seedOf } from '../pen/numbers.js';
import { paintAcross } from '../pen/paint-across.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import { PIECE_ART } from '../pieces/index.js';
import { drawStroke } from '../things/drawn.js';
import { drawWords } from './draw-words.js';
import type { FrameView } from './view.js';

interface SheetColours {
  readonly wash: string;
  readonly cut: string;
  readonly number: string;
}
/** The four backgrounds a cut-open thing can lie on. */
export const SHEETS: Readonly<Record<BenchFrame['sheet'], SheetColours>> = {
  paper: { wash: '#E6D9B8', cut: '#CDBE9A', number: '#A08A56' },
  water: { wash: '#8FA3A8', cut: '#71868C', number: '#33404F' },
  flesh: { wash: '#D9A48C', cut: '#C98F78', number: '#8A4E3F' },
  night: { wash: '#212B39', cut: '#33404F', number: '#B9C2C4' },
};

function drawSheet(pen: Pen, { wash, cut }: SheetColours, { above }: FrameView): void {
  paintAcross(pen, wash, -above - 2, above + 4);
  cuts(
    pen,
    cut,
    Array.from({ length: 70 }, (_, index) => {
      const x = chance(index) * STAGE_WIDTH - 20;
      const y = -above + chance(index + 90) * above;
      return [x, y, 14 + chance(index + 30) * 40, 0.9, (chance(index + 60) - 0.5) * 0.08] as const;
    }),
  );
}

function drawPart(pen: Pen, part: BenchPartFrame, unit: number, { time }: FrameView): void {
  if (part.alpha <= 0.01) return;
  pen.save();
  pen.fade(part.alpha);
  pen.translate(part.dx + part.pivot.x, part.dy + part.pivot.y);
  if (part.thread) pen.glow(0, 0, 34, YELLOW_RGB, 0.2);
  pen.rotate((part.turn * Math.PI) / 180);
  if (part.kind === 'drawn') {
    pen.translate(-part.pivot.x, -part.pivot.y);
    part.strokes.forEach((stroke, index) => drawStroke(pen, stroke, seedOf(part.id) + index));
  } else {
    // A piece is drawn in stage units, so that its lines are as thick as everywhere else.
    pen.scale(1 / unit);
    const { from, to, share } = part.state;
    PIECE_ART[part.name](pen, {
      width: part.width * unit,
      height: part.height * unit,
      time,
      is: (name) => (from === name ? 1 - share : 0) + (to === name ? share : 0),
      thread: part.thread,
      seed: part.seed,
    });
  }
  pen.restore();
}

export function drawBench(pen: Pen, frame: BenchFrame, view: FrameView): void {
  const { camera, origin, unit } = frame;
  const sheet = SHEETS[frame.sheet];
  drawSheet(pen, sheet, view);
  drawWords(pen, frame.number, sheet.number);
  pen.save();
  // The middle of the sheet of 100 by 100 is the middle of the picture.
  pen.translate(STAGE_WIDTH / 2, origin.y + 50 * unit);
  pen.scale(camera.zoom);
  pen.translate(-camera.x, -camera.y);
  pen.translate(origin.x, origin.y);
  pen.scale(unit);
  for (const part of frame.parts) drawPart(pen, part, unit, view);
  pen.restore();
}

/** A thin line from the part to its name. The name stands on a small sheet of paper beside the part, or on the dark ground. */
export function drawBenchLabel(pen: Pen, { label }: BenchFrame): void {
  if (label === null) return;
  const { x, y } = label.to;
  const onSheet = label.on === 'sheet';
  const middle = label.y - label.size * 0.35;
  const end: Spot = onSheet ? [label.x, middle] : [clamp(label.x, x - 40, x + 40), 12];
  pen.save();
  pen.fade(label.alpha);
  line(pen, [[x, y], end], onSheet ? PAPER : INK, 4.4);
  line(pen, [[x, y], end], onSheet ? INK : PAPER, 1.6);
  dot(pen, x, y, 4.6, INK);
  dot(pen, x, y, 2.8, YELLOW);
  if (onSheet) {
    const half = (wordWidth(label.text) * label.size) / 2 + 9;
    const high = 13.5;
    const paper: readonly Spot[] = [
      [label.x - half, middle - high],
      [label.x + half, middle - high],
      [label.x + half, middle + high],
      [label.x - half, middle + high],
    ];
    shape(pen, paper, INK, 0.5, seedOf(label.text));
    shape(pen, inset(paper, label.x, middle, 1.8), PAPER, 0.4, seedOf(label.text) + 1);
  }
  pen.restore();
  drawWords(pen, label, onSheet ? INK : PAPER);
}

/** The same shape, this much smaller on every side. */
const inset = (spots: readonly Spot[], midX: number, midY: number, by: number): readonly Spot[] =>
  spots.map(([x, y]): Spot => [x - Math.sign(x - midX) * by, y - Math.sign(y - midY) * by]);
