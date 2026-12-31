import { useCallback, useEffect, useRef } from 'react';
import { cappedPixelRatio } from '../../universe/space/frame-clock';
import type { DrawingProps } from './drawing-props';
import type { Paint, Shape } from './shapes';
import { useFrames } from './use-frames';

const rgba = (colour: string, alpha: number): string => {
  const value = Number.parseInt(colour.slice(1), 16);
  return `rgba(${String(value >> 16)},${String((value >> 8) & 255)},${String(value & 255)},${alpha.toFixed(3)})`;
};

function styleOf(c: CanvasRenderingContext2D, paint: Paint): string | CanvasGradient {
  if ('colour' in paint) return rgba(paint.colour, paint.alpha ?? 1);
  const gradient =
    'radius' in paint
      ? c.createRadialGradient(...paint.centre, 0, ...paint.centre, paint.radius)
      : c.createLinearGradient(...paint.from, ...paint.to);
  for (const [offset, colour, alpha] of paint.stops) gradient.addColorStop(offset, rgba(colour, alpha));
  return gradient;
}

function paintShape(c: CanvasRenderingContext2D, shape: Shape): void {
  switch (shape.kind) {
    case 'path': {
      const path = new Path2D(shape.d);
      c.globalCompositeOperation = shape.light === true ? 'lighter' : 'source-over';
      if (shape.fill !== undefined) {
        c.fillStyle = styleOf(c, shape.fill);
        c.fill(path);
      }
      if (shape.stroke !== undefined) {
        c.strokeStyle = styleOf(c, shape.stroke.paint);
        c.lineWidth = shape.stroke.width;
        c.stroke(path);
      }
      return;
    }
    case 'dot':
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = rgba(shape.colour, shape.alpha);
      c.beginPath();
      c.arc(shape.x, shape.y, shape.r, 0, Math.PI * 2);
      c.fill();
      return;
    case 'group':
      c.save();
      if (shape.within !== undefined) c.clip(new Path2D(shape.within));
      if (shape.at !== undefined) {
        c.translate(shape.at.x, shape.at.y);
        c.rotate(shape.at.turn);
        c.scale(shape.at.scale, shape.at.scale);
      }
      for (const inner of shape.shapes) paintShape(c, inner);
      c.restore();
  }
}

/** The drawing on a 2D canvas that fills its parent. Decorative: the words say what it shows. */
export function Drawing({ draw, running }: DrawingProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useCallback(
    (seconds: number) => {
      const node = canvas.current;
      const c = node?.getContext('2d');
      if (node === null || c === null || c === undefined || node.clientWidth === 0) return;
      const { clientWidth: width, clientHeight: height } = node;
      const ratio = cappedPixelRatio(window.devicePixelRatio);
      const [wide, high] = [Math.round(width * ratio), Math.round(height * ratio)];
      if (node.width !== wide || node.height !== high) {
        node.width = wide;
        node.height = high;
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      for (const shape of draw(seconds, width, height)) paintShape(c, shape);
    },
    [draw],
  );
  useFrames(running, frame);
  useEffect(() => {
    const node = canvas.current;
    if (node === null) return undefined;
    // Also called once at the start, so a picture that does not move is drawn too.
    const observer = new ResizeObserver(() => frame(0));
    observer.observe(node);
    return () => observer.disconnect();
  }, [frame]);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  );
}
