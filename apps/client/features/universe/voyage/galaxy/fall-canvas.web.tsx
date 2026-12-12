import { useEffect, useLayoutEffect, useRef } from 'react';
import { cappedPixelRatio } from '../../space/frame-clock';
import type { FallCanvasProps } from './fall-canvas-props';

/**
 * A 2D canvas that fills its parent and is painted again each time the screen is drawn again (`paint` changes with each
 * frame). The drawing buffer is never denser than the space views' pixel ratio cap (1.5). Decorative: places and
 * questions are reached through the buttons over it, never through the picture.
 */
export function FallCanvas({ paint, testID }: FallCanvasProps) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef({ width: 0, height: 0 });
  const latest = useRef(paint);

  const draw = (): void => {
    const node = canvas.current;
    const ctx = node?.getContext('2d');
    const { width, height } = size.current;
    if (node === null || node === undefined || ctx === null || ctx === undefined || width === 0) return;
    const ratio = cappedPixelRatio(window.devicePixelRatio);
    if (node.width !== Math.round(width * ratio) || node.height !== Math.round(height * ratio)) {
      node.width = Math.round(width * ratio);
      node.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    latest.current(ctx, width, height);
  };

  useLayoutEffect(() => {
    latest.current = paint;
    draw();
  });

  useEffect(() => {
    const node = holder.current;
    if (node === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined) return;
      size.current = { width: entry.contentRect.width, height: entry.contentRect.height };
      draw();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={holder}
      data-testid={testID}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <canvas ref={canvas} aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}
