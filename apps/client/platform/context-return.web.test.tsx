import { act } from 'react';
import { createRoot } from 'test-renderer';
import { contextReturn } from '../features/universe/space/context-return';
import { useContextReturn } from '../features/universe/use-context-return.web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The web's watch over the real document: a restored canvas, or the tab coming back in front, tries 3D again (#932). */
describe('3D coming back after a lost context, in the browser', () => {
  let visibility: DocumentVisibilityState;
  const show = (next: DocumentVisibilityState) => {
    visibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    contextReturn.drew();
  });
  afterEach(() => contextReturn.drew());

  function mount(lost: boolean, retry: () => void) {
    function Host({ on }: { on: boolean }) {
      useContextReturn(on, retry);
      return null;
    }
    const root = createRoot();
    act(() => root.render(<Host on={lost} />));
    return {
      root,
      set: (on: boolean) => act(() => root.render(<Host on={on} />)),
    };
  }

  it('retries when the browser restores the canvas that was lost', () => {
    const retry = jest.fn();
    const canvas = document.createElement('canvas');
    contextReturn.hold(canvas);
    const view = mount(true, retry);
    act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')));
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => view.root.unmount());
  });

  it('retries when the tab comes back in front, though the context never returned, on each return', () => {
    const retry = jest.fn();
    contextReturn.hold(document.createElement('canvas'));
    const view = mount(true, retry);
    act(() => show('hidden'));
    expect(retry).not.toHaveBeenCalled();
    act(() => show('visible'));
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => show('hidden'));
    act(() => show('visible'));
    expect(retry).toHaveBeenCalledTimes(2);
    act(() => view.root.unmount());
  });

  it('holds no lost canvas once the Universe unmounts', () => {
    const retry = jest.fn();
    const canvas = document.createElement('canvas');
    contextReturn.hold(canvas);
    const view = mount(false, retry);
    act(() => view.root.unmount());
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    const later = mount(true, retry);
    expect(retry).not.toHaveBeenCalled();
    act(() => later.root.unmount());
  });

  it('watches nothing while 3D is not lost', () => {
    const retry = jest.fn();
    const view = mount(false, retry);
    act(() => show('hidden'));
    act(() => show('visible'));
    expect(retry).not.toHaveBeenCalled();
    view.set(true);
    act(() => show('visible'));
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => view.root.unmount());
  });
});
