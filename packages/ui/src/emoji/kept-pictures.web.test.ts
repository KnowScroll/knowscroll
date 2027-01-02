/// <reference types="node" />
import { DecompressionStream } from 'node:stream/web';
import { TextDecoder, TextEncoder } from 'node:util';
import { gzipSync } from 'node:zlib';
import { createKeeper, edgeFor, type EmojiPlayer } from './kept-pictures';

// Every browser has these; the one the tests run in does not.
Object.assign(globalThis, { DecompressionStream, TextDecoder, TextEncoder });

const drawn = jest.fn();
const pen = { clearRect: jest.fn(), drawImage: drawn };
const animation = { ip: 0, op: 120, fr: 60, rest: 60 };

/** A player that notes which pictures it was asked to draw. */
function player() {
  const asked: number[] = [];
  const ended = jest.fn();
  const load: EmojiPlayer['loadAnimation'] = ({ container }) => {
    container.append(document.createElement('canvas'));
    return { totalFrames: 120, frameRate: 60, goToAndStop: (frame) => asked.push(frame), destroy: ended };
  };
  return { asked, ended, loadPlayer: () => Promise.resolve({ loadAnimation: load }) };
}

beforeEach(() => {
  drawn.mockClear();
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => pen as unknown as CanvasRenderingContext2D);
});
afterEach(() => jest.restoreAllMocks());

const packed = () => new Uint8Array(gzipSync(JSON.stringify(animation)));
const plain = () => new TextEncoder().encode(JSON.stringify(animation));

test('an emoji is drawn once, 25 pictures a second, whoever asks', async () => {
  const { asked, ended, loadPlayer } = player();
  const read = jest.fn(() => Promise.resolve(plain()));
  const keeper = createKeeper({ loadPlayer, read });
  const [one, two] = await Promise.all([keeper.take('a.bin', 64).pictures, keeper.take('a.bin', 64).pictures]);
  expect(one).toBe(two);
  expect(read).toHaveBeenCalledTimes(1);
  expect(asked).toHaveLength(50);
  expect(asked[0]).toBe(0);
  expect(asked[25]).toBeCloseTo(60);
  expect(ended).toHaveBeenCalledTimes(1);
  expect(document.querySelectorAll('[data-emoji-drawing]')).toHaveLength(0);
});

test('a file that a server left packed is unpacked here', async () => {
  const { asked, loadPlayer } = player();
  const keeper = createKeeper({ loadPlayer, read: () => Promise.resolve(packed()) });
  await keeper.take('a.bin', 64).pictures;
  expect(asked).toHaveLength(50);
});

test('it starts with its whole picture and goes round', async () => {
  const { loadPlayer } = player();
  const keeper = createKeeper({ loadPlayer, read: () => Promise.resolve(plain()) });
  const kept = await keeper.take('a.bin', 64).pictures;
  const at = (seconds: number) => {
    drawn.mockClear();
    kept?.draw(pen as unknown as CanvasRenderingContext2D, 64, seconds);
    const [, x, y] = drawn.mock.calls[0] as number[];
    return [x, y];
  };
  // Ten pictures a row: the 25th stands in the third row, at the sixth place.
  // Two empty dots between them, or the edge of one would show at the edge of the next.
  expect(at(0)).toEqual([5 * 66, 2 * 66]);
  expect(at(1)).toEqual([0, 0]);
  expect(at(2)).toEqual(at(0));
});

test('a long moment in which nothing can be seen is left out', async () => {
  const { asked, loadPlayer } = player();
  const file = () => new TextEncoder().encode(JSON.stringify({ ...animation, skip: [[30, 90]] }));
  const keeper = createKeeper({ loadPlayer, read: () => Promise.resolve(file()) });
  await keeper.take('a.bin', 64).pictures;
  expect(asked.length).toBeLessThanOrEqual(26);
  expect(asked.filter((frame) => frame > 30 && frame < 90)).toEqual([]);
  expect(asked.at(-1)).toBeGreaterThan(110);
});

test('what nobody waits for any more is not drawn', async () => {
  const { asked, loadPlayer } = player();
  const read = jest.fn((_: string) => Promise.resolve(plain()));
  const keeper = createKeeper({ loadPlayer, read });
  const passed = keeper.take('a', 64);
  passed.drop();
  expect(await passed.pictures).toBeUndefined();
  expect(asked).toEqual([]);
  expect(await keeper.take('a', 64).pictures).toBeDefined();
});

test('a file that is slow to come holds up no other', async () => {
  const { loadPlayer } = player();
  const read = (url: string) => (url === 'slow' ? new Promise<never>(() => undefined) : Promise.resolve(plain()));
  const keeper = createKeeper({ loadPlayer, read });
  void keeper.take('slow', 64);
  expect(await keeper.take('a', 64).pictures).toBeDefined();
});

test('somebody whose own try failed takes nothing from the next one who asks', async () => {
  const { loadPlayer } = player();
  const read = jest
    .fn<Promise<Uint8Array<ArrayBuffer>>, []>()
    .mockRejectedValueOnce(new Error('no net'))
    .mockResolvedValue(plain());
  const keeper = createKeeper({ loadPlayer, read });
  const failed = keeper.take('a', 64);
  expect(await failed.pictures).toBeUndefined();
  const next = keeper.take('a', 64);
  failed.drop();
  failed.drop();
  expect(await next.pictures).toBeDefined();
});

test('a file that is not there, or not an animation, is nothing, and can be asked for again', async () => {
  const { loadPlayer } = player();
  const read = jest
    .fn<Promise<Uint8Array<ArrayBuffer>>, []>()
    .mockRejectedValueOnce(new Error('404'))
    .mockResolvedValueOnce(new TextEncoder().encode('<!doctype html>'))
    .mockResolvedValue(plain());
  const keeper = createKeeper({ loadPlayer, read });
  expect(await keeper.take('a.bin', 64).pictures).toBeUndefined();
  expect(await keeper.take('a.bin', 64).pictures).toBeUndefined();
  expect(await keeper.take('a.bin', 64).pictures).toBeDefined();
});

test('what nobody shows any more goes when there is too much, the oldest first', async () => {
  const { loadPlayer } = player();
  const read = jest.fn((_: string) => Promise.resolve(plain()));
  // One of them is 50 pictures of 66 x 66, 4 bytes a dot.
  const keeper = createKeeper({ loadPlayer, read, most: 2.5 * 50 * 66 * 66 * 4 });
  const [a, b] = [keeper.take('a', 64), keeper.take('b', 64)];
  await Promise.all([a.pictures, b.pictures]);
  a.drop();
  b.drop();
  await keeper.take('c', 64).pictures;
  read.mockClear();
  await keeper.take('b', 64).pictures;
  expect(read).not.toHaveBeenCalled();
  await keeper.take('a', 64).pictures;
  expect(read).toHaveBeenCalledTimes(1);
});

test('what is in view never goes', async () => {
  const { loadPlayer } = player();
  const read = jest.fn((_: string) => Promise.resolve(plain()));
  const keeper = createKeeper({ loadPlayer, read, most: 1 });
  await keeper.take('a', 64).pictures;
  await keeper.take('b', 64).pictures;
  read.mockClear();
  await keeper.take('a', 64).pictures;
  expect(read).not.toHaveBeenCalled();
});

test('three sizes are enough', () => {
  expect([26, 52, 64, 65, 80, 116, 152, 400].map(edgeFor)).toEqual([64, 64, 64, 96, 96, 160, 160, 160]);
});
