import { inPlainMemory } from './plain-canvas';

const asked: unknown[] = [];
const getContext = () => Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')?.value as unknown;

beforeEach(() => {
  asked.length = 0;
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((_kind: string, setting?: unknown) => {
    asked.push(setting);
    return null;
  });
});
afterEach(() => jest.restoreAllMocks());

test('a canvas made inside stays in ordinary memory, and one made later does not', () => {
  const made = inPlainMemory(() => document.createElement('canvas').getContext('2d'));
  expect(made).toBeNull();
  document.createElement('canvas').getContext('2d');
  expect(asked).toEqual([{ willReadFrequently: true }, undefined]);
});

test('all is as before when the drawing fails', () => {
  const before = getContext();
  expect(() =>
    inPlainMemory(() => {
      throw new Error('broken file');
    }),
  ).toThrow('broken file');
  expect(getContext()).toBe(before);
});
