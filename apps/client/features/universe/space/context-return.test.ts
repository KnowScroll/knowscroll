import { createContextReturn, type WatchedPage } from './context-return';

/** A page that is in front or away, and says when it comes back. */
function pageStub(visible = true) {
  const listeners = new Set<() => void>();
  const page: WatchedPage & { visibleNow: boolean } = {
    visibleNow: visible,
    visible: () => page.visibleNow,
    onVisible: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return {
    page,
    away: () => void (page.visibleNow = false),
    back: () => {
      page.visibleNow = true;
      listeners.forEach((listener) => listener());
    },
    listening: () => listeners.size,
  };
}

/** A lost canvas: the browser restores it by an event on it. */
const canvas = () => new EventTarget();
const restore = (target: EventTarget) => target.dispatchEvent(new Event('webglcontextrestored'));

describe('trying 3D again after the browser dropped it (#932)', () => {
  it('tries again once when a held canvas is restored', () => {
    const back = createContextReturn();
    const lost = canvas();
    const retry = jest.fn();
    back.hold(lost);
    back.watch(pageStub().page, retry);
    expect(retry).not.toHaveBeenCalled();
    restore(lost);
    expect(retry).toHaveBeenCalledTimes(1);
    restore(lost);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('tries again when a canvas was restored before anything watched', () => {
    const back = createContextReturn();
    const lost = canvas();
    back.hold(lost);
    restore(lost);
    const retry = jest.fn();
    back.watch(pageStub().page, retry);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('waits for the page to come back when the context returned while it was away', () => {
    const back = createContextReturn();
    const lost = canvas();
    const retry = jest.fn();
    const page = pageStub(false);
    back.hold(lost);
    back.watch(page.page, retry);
    restore(lost);
    expect(retry).not.toHaveBeenCalled();
    page.back();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('tries again when the page comes back, though nothing was restored', () => {
    const back = createContextReturn();
    const retry = jest.fn();
    const page = pageStub(false);
    back.hold(canvas());
    back.watch(page.page, retry);
    page.back();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('does not try a second time until 3D has drawn: a retry that fails stays in the lists', () => {
    const back = createContextReturn();
    const retry = jest.fn();
    const page = pageStub(false);
    const first = canvas();
    back.hold(first);
    const stopFirst = back.watch(page.page, retry);
    page.back();
    expect(retry).toHaveBeenCalledTimes(1);
    stopFirst();
    // The fresh stage lost its context too, and the lists stand in again.
    const second = canvas();
    back.hold(second);
    const again = jest.fn();
    const stopSecond = back.watch(page.page, again);
    restore(second);
    page.back();
    expect(again).not.toHaveBeenCalled();
    stopSecond();
    // 3D drew once more: a later loss may be tried again.
    back.drew();
    const third = canvas();
    back.hold(third);
    const later = jest.fn();
    back.watch(page.page, later);
    restore(third);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('stops listening to a canvas once 3D has drawn, and when the watch ends', () => {
    const back = createContextReturn();
    const lost = canvas();
    const retry = jest.fn();
    const page = pageStub();
    back.hold(lost);
    const stop = back.watch(page.page, retry);
    expect(page.listening()).toBe(1);
    stop();
    expect(page.listening()).toBe(0);
    restore(lost);
    expect(retry).not.toHaveBeenCalled();
    back.drew();
    const after = jest.fn();
    back.watch(page.page, after);
    expect(after).not.toHaveBeenCalled();
  });
});
