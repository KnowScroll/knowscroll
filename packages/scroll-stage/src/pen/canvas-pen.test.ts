import { describe, expect, it } from 'vitest';
import { CanvasPen, SpriteCache, type Canvas2D } from './canvas-pen.js';

const fonts = { display: 'Display', text: 'Text' };

/** A canvas that only writes down the words it is asked to draw. */
function paper() {
  const drawn: { how: 'fill' | 'outline'; colour: unknown; x: number; y: number; alpha: unknown }[] = [];
  const canvas: Partial<Canvas2D> = {
    globalAlpha: 1,
    setLineDash: () => undefined,
    fillText: (_words, x, y) => drawn.push({ how: 'fill', colour: canvas.fillStyle, x, y, alpha: canvas.globalAlpha }),
    strokeText: (_words, x, y) =>
      drawn.push({ how: 'outline', colour: canvas.strokeStyle, x, y, alpha: canvas.globalAlpha }),
  };
  const noSheet = () => {
    throw new Error('words need no sheet');
  };
  return { drawn, pen: new CanvasPen(canvas as Canvas2D, new SpriteCache({ sheet: noSheet, fonts }, 2), fonts) };
}
const style = { colour: 'white', align: 'center', face: 'display', outline: 'wall' } as const;

describe('words with a border', () => {
  it('draws the border of small words as an outline', () => {
    const { drawn, pen } = paper();
    pen.text('Alexandria', 200, 100, { ...style, size: 16 });
    expect(drawn.map(({ how, colour }) => [how, colour])).toEqual([
      ['outline', 'wall'],
      ['fill', 'white'],
    ]);
  });

  it('never asks for the outline of a large number: a browser needs 50 ms for its first frame', () => {
    const { drawn, pen } = paper();
    pen.fade(0.5);
    pen.text('38,100', 200, 100, { ...style, size: 90 });
    const number = drawn.at(-1);
    const border = drawn.slice(0, -1);
    expect(drawn.every(({ how }) => how === 'fill')).toBe(true);
    expect(number).toEqual({ how: 'fill', colour: 'white', x: 200, y: 100, alpha: 0.5 });
    expect(border.every(({ colour, alpha }) => colour === 'wall' && alpha === 0.25)).toBe(true);
    // As wide as the outline was: 0.15 of the size, on every side.
    expect(Math.max(...border.map(({ x }) => x))).toBeCloseTo(200 + 13.5);
    expect(Math.min(...border.map(({ y }) => y))).toBeCloseTo(100 - 13.5);
  });
});
