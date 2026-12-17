import { inPlainMemory } from './plain-canvas';

const asked: unknown[] = [];
const own = HTMLCanvasElement.prototype.getContext;
const note = function (this: HTMLCanvasElement, _kind: string, setting?: unknown) {
  asked.push(setting);
  return null;
};

beforeEach(() => {
  asked.length = 0;
  HTMLCanvasElement.prototype.getContext = note as typeof own;
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = own;
});

test('a canvas made inside stays in ordinary memory, and one made later does not', () => {
  const made = inPlainMemory(() => document.createElement('canvas').getContext('2d'));
  expect(made).toBeNull();
  document.createElement('canvas').getContext('2d');
  expect(asked).toEqual([{ willReadFrequently: true }, undefined]);
});

test('all is as before when the drawing fails', () => {
  expect(() =>
    inPlainMemory(() => {
      throw new Error('broken file');
    }),
  ).toThrow('broken file');
  expect(HTMLCanvasElement.prototype.getContext).toBe(note);
});
