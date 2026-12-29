import { boundsOf, type Drawing } from '@knowscroll/scroll-model/stage';
import { inkMark } from '../pen/ink-mark.js';
import type { Spot } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';

const ANYWHERE = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity } as const;
/** A line thinner than this is lost when the thing stands small beside others. */
const THINNEST = 0.7;

/** A thing that was made for one story, standing with its foot in the middle at 0,0. */
export function drawDrawing(pen: Pen, drawing: Drawing, detail: number): void {
  const { left, right, top, bottom } = boundsOf(drawing.marks);
  const unit = drawing.height / Math.max(1, bottom - top);
  const width = (right - left) * unit;
  const area = { left: -width / 2 - 3, top: -drawing.height - 3, width: width + 6, height: drawing.height + 6 };
  const onStage = (path: readonly number[]): readonly Spot[] =>
    Array.from({ length: Math.floor(path.length / 2) }, (_, index) => [
      ((path[index * 2] ?? 0) / 2 - (left + right) / 2) * unit,
      ((path[index * 2 + 1] ?? 0) / 2 - bottom) * unit,
    ]);
  pen.sprite(`drawn ${drawing.id}`, area, detail, (sheet) => {
    drawing.marks.forEach((mark, index) => {
      const line =
        mark.ink === 'line' ? { width: Math.max(THINNEST, mark.width * unit), dashed: mark.dashed === true } : null;
      const paths = mark.paths.map(onStage);
      inkMark(sheet, { tone: mark.tone, alpha: mark.light ?? 1, line, paths, seed: index + 1 }, ANYWHERE);
    });
  });
}
