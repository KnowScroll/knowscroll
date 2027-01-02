import { expect, it } from 'vitest';
import { CanvasPen, SpriteCache, type Canvas2D } from '../pen/canvas-pen.js';
import { drawNumberOnWall } from './draw-words.js';

const fonts = { display: 'Display', text: 'Text' };

/** A canvas that writes down which words and which sheets it gets, and how strong they are. */
function canvasThatTells() {
  const told: string[] = [];
  const canvas: Partial<Canvas2D> = {
    globalAlpha: 1,
    save: () => undefined,
    restore: () => {
      canvas.globalAlpha = 1;
    },
    scale: () => undefined,
    translate: () => undefined,
    fillText: (words: string) => told.push(`${words} at ${canvas.globalAlpha}`),
    drawImage: () => told.push(`a sheet at ${canvas.globalAlpha}`),
  };
  return { told, context: canvas as Canvas2D };
}

it('makes a number on a wall and its border once, and fades both as one drawing', () => {
  const page = canvasThatTells();
  const sheet = canvasThatTells();
  let sheets = 0;
  const image = {} as CanvasImageSource;
  const newSheet = () => {
    sheets += 1;
    return { context: sheet.context, image };
  };
  const pen = new CanvasPen(page.context, new SpriteCache({ sheet: newSheet, fonts }, 2), fonts);
  for (const alpha of [0.25, 0.5, 1])
    drawNumberOnWall(pen, { text: '38,100', x: 206, y: -268, size: 93, alpha }, 'white', 'wall');

  expect(page.told).toEqual(['a sheet at 0.25', 'a sheet at 0.5', 'a sheet at 1']);
  expect(sheets).toBe(1);
  expect(new Set(sheet.told)).toEqual(new Set(['38,100 at 1']));
});
