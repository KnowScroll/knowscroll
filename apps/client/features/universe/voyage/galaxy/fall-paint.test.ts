import { holdsPicture, paintFall, type FallPaint } from './fall-paint';

// The 2D probe canvas the smear reads the galaxy's canvas through: a stand-in whose four pixels the test sets.
let pixels = new Uint8ClampedArray(64);
const probeCalls = { reads: 0 };
const probeContext = {
  clearRect: () => undefined,
  drawImage: () => undefined,
  getImageData: () => {
    probeCalls.reads += 1;
    return { data: pixels };
  },
};
beforeAll(() => {
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => probeContext }),
  };
});
afterAll(() => {
  delete (globalThis as { document?: unknown }).document;
});

const drawCalls = (): { context: CanvasRenderingContext2D; drawn: () => number } => {
  let images = 0;
  const context = new Proxy(
    {},
    {
      get: (_target, name) => (name === 'drawImage' ? () => (images += 1) : () => undefined),
      set: () => true,
    },
  ) as CanvasRenderingContext2D;
  return { context, drawn: () => images };
};

const HOLE = { x: 200, y: 300, radius: 40, axisX: 0, axisY: 1, axisLength: 0.3 };
const dive = (source: object | null): FallPaint => ({
  width: 400,
  height: 600,
  moment: { step: 'dive', seconds: 1, q: 0.5 },
  time: 1,
  hole: HOLE,
  ships: [],
  smearFrom: source as CanvasImageSource | null,
  smear: true,
});

describe('the smear of the frame', () => {
  it('copies the galaxy canvas when it holds its picture, three times', () => {
    pixels = new Uint8ClampedArray(64).fill(9);
    const { context, drawn } = drawCalls();
    paintFall(context, dive({}));
    expect(drawn()).toBe(3);
  });

  it('skips itself when the canvas reads as empty (its host did not keep the drawing buffer)', () => {
    pixels = new Uint8ClampedArray(64);
    const { context, drawn } = drawCalls();
    paintFall(context, dive({}));
    expect(drawn()).toBe(0);
  });

  it('is not drawn with no canvas to copy, and not when the owner switched it off', () => {
    pixels = new Uint8ClampedArray(64).fill(9);
    const none = drawCalls();
    paintFall(none.context, dive(null));
    const off = drawCalls();
    paintFall(off.context, { ...dive({}), smear: false });
    expect(none.drawn() + off.drawn()).toBe(0);
  });

  it('reads a canvas back only now and then: a yes is kept for two seconds, a no for 200 ms', () => {
    const source = {};
    pixels = new Uint8ClampedArray(64).fill(1);
    probeCalls.reads = 0;
    expect(holdsPicture(source as CanvasImageSource, 10_000)).toBe(true);
    expect(holdsPicture(source as CanvasImageSource, 11_900)).toBe(true);
    expect(probeCalls.reads).toBe(1);
    pixels = new Uint8ClampedArray(64);
    expect(holdsPicture(source as CanvasImageSource, 12_100)).toBe(false);
    expect(holdsPicture(source as CanvasImageSource, 12_200)).toBe(false);
    expect(probeCalls.reads).toBe(2);
    pixels = new Uint8ClampedArray(64).fill(1);
    expect(holdsPicture(source as CanvasImageSource, 12_400)).toBe(true);
    expect(probeCalls.reads).toBe(3);
  });
});
