import { act, type ReactNode } from 'react';
import { Drawing } from '../features/access/coming/drawing.web';

const { createRoot } = jest.requireActual<{
  createRoot: (host: Element) => { render: (node: ReactNode) => void; unmount: () => void };
}>('react-dom/client');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The drawing of a coming page over a real canvas element, whose 2D context the browser may refuse, take away and give back. */
describe('the drawing in the browser', () => {
  const pen = { setTransform: jest.fn(), beginPath: jest.fn(), arc: jest.fn(), fill: jest.fn() };
  const draw = jest.fn(() => [{ kind: 'dot', x: 1, y: 1, r: 1, colour: '#ffffff', alpha: 1 } as const]);
  const resized: (() => void)[] = [];

  function show(context: object | null) {
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    jest.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
    jest.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(692);
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    act(() => root.render(<Drawing draw={draw} running={false} />));
    return { canvas: host.querySelector('canvas')!, end: () => act(() => root.unmount()) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    resized.length = 0;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(then: () => void) {
        resized.push(then);
      }
      observe() {}
      disconnect() {}
    };
  });
  afterEach(() => jest.restoreAllMocks());

  it('goes on without a context, so a page whose feature is switched on still opens', () => {
    const view = show(null);
    act(() => resized.forEach((then) => then()));
    expect(draw).toHaveBeenCalledWith(0, 360, 692);
    view.end();
  });

  it('draws a still picture again when the browser gives the canvas back empty', () => {
    const view = show(pen);
    act(() => resized.forEach((then) => then()));
    expect(pen.fill).toHaveBeenCalledTimes(1);
    act(() => void view.canvas.dispatchEvent(new Event('contextrestored')));
    expect(pen.fill).toHaveBeenCalledTimes(2);
    view.end();
  });
});
