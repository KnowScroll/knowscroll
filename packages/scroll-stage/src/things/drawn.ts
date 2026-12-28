import { boundsOf, type Drawing, type Stroke, type Tone } from '@knowscroll/scroll-model/stage';
import { curve, cuts, dot, line, ring, shape, type Spot } from '../pen/marks.js';
import { seedOf } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { FLESH, INK, PAPER, WARM, WATER, YELLOW } from '../pen/tones.js';

/** What a tone of the drawing language is on paper. A drawing asks for a tone, never for a colour. */
const COLOURS: Readonly<Record<Tone, string>> = {
  ink: INK,
  pale: PAPER,
  mid: WARM[1],
  water: WATER,
  flesh: FLESH,
  thread: YELLOW,
};

/** A few cuts inside a black shape: they make an outline look carved, whoever drew it. */
function carve(pen: Pen, spots: readonly Spot[], round: boolean): void {
  const xs = spots.map((spot) => spot[0]);
  const ys = spots.map((spot) => spot[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  if (width < 9 || height < 9) return;
  pen.save();
  if (round) curve(pen, spots);
  else {
    pen.beginPath();
    spots.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
    pen.closePath();
  }
  pen.clip();
  const lines = Math.min(7, Math.floor(height / 5));
  cuts(
    pen,
    WARM[2],
    Array.from({ length: lines }, (_, index) => {
      const x = left + width * (0.12 + ((index * 37) % 23) / 100);
      return [
        x,
        top + ((index + 0.7) / lines) * height,
        width * (0.16 + ((index * 53) % 19) / 100),
        0.5,
        0.03,
      ] as const;
    }),
  );
  pen.restore();
}

/** Draws one stroke on the sheet of 100 by 100. */
export function drawStroke(pen: Pen, stroke: Stroke, seed: number): void {
  if (stroke.draw === 'cut') {
    const dx = stroke.to[0] - stroke.from[0];
    const dy = stroke.to[1] - stroke.from[1];
    cuts(pen, WARM[0], [[stroke.from[0], stroke.from[1], Math.hypot(dx, dy), 0.7, Math.atan2(dy, dx)]]);
    return;
  }
  const colour = COLOURS[stroke.tone];
  switch (stroke.draw) {
    case 'shape':
      shape(pen, stroke.points, colour, 0.35, seed);
      if (stroke.tone === 'ink') carve(pen, stroke.points, false);
      return;
    case 'smooth':
      curve(pen, stroke.points);
      pen.fill(colour);
      if (stroke.tone === 'ink') carve(pen, stroke.points, true);
      return;
    case 'circle':
      dot(pen, stroke.at[0], stroke.at[1], stroke.r, colour);
      return;
    case 'ring':
      ring(pen, stroke.at[0], stroke.at[1], stroke.r, stroke.width, colour);
      return;
    case 'bar':
      line(pen, [stroke.from, stroke.to], colour, stroke.width);
      return;
    case 'line':
      // A thread on black needs an edge of its own, or it is lost.
      if (stroke.tone === 'thread') {
        curve(pen, stroke.points, false);
        pen.stroke(INK, stroke.width + 1.4);
      }
      curve(pen, stroke.points, false);
      pen.stroke(colour, stroke.width);
  }
}

/** A thing that was made for one story, standing with its foot in the middle at 0,0. */
export function drawDrawing(pen: Pen, drawing: Drawing, detail: number): void {
  const { left, right, top, bottom } = boundsOf(drawing.strokes);
  const unit = drawing.height / Math.max(1, bottom - top);
  const area = {
    left: ((left - right) / 2) * unit - 3,
    top: -drawing.height - 3,
    width: (right - left) * unit + 6,
    height: drawing.height + 6,
  };
  pen.sprite(`drawn ${drawing.id}`, area, detail, (sheet) => {
    sheet.scale(unit);
    sheet.translate(-(left + right) / 2, -bottom);
    drawing.strokes.forEach((stroke, index) => drawStroke(sheet, stroke, seedOf(drawing.id) + index));
  });
}
