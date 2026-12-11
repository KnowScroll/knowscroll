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

  it('tries again after a retry whose stage lost its context too, on each later page return', () => {
    const back = createContextReturn();
    const page = pageStub(false);
    const retry = jest.fn();
    back.hold(canvas());
    back.watch(page.page, retry);
    page.back();
    expect(retry).toHaveBeenCalledTimes(1);
    // The fresh stage lost its context before drawing: the lists stand in, and the next return tries once more.
    back.hold(canvas());
    page.away();
    page.back();
    expect(retry).toHaveBeenCalledTimes(2);
    page.away();
    page.back();
    expect(retry).toHaveBeenCalledTimes(3);
  });

  it('tries again when the fresh stage\u2019s canvas is restored too, but only twice in a row without 3D drawing', () => {
    const back = createContextReturn();
    const page = pageStub();
    const retry = jest.fn();
    const stop = back.watch(page.page, retry);
    for (let round = 0; round < 4; round++) {
      const lost = canvas();
      back.hold(lost);
      restore(lost);
    }
    expect(retry).toHaveBeenCalledTimes(2);
    // 3D drew once more: the cap starts again.
    back.drew();
    const next = canvas();
    back.hold(next);
    restore(next);
    expect(retry).toHaveBeenCalledTimes(3);
    stop();
  });

  it('does not retry by itself: a failed stage with no restore and no return waits', () => {
    const back = createContextReturn();
    const retry = jest.fn();
    const page = pageStub();
    back.hold(canvas());
    back.watch(page.page, retry);
    expect(retry).not.toHaveBeenCalled();
  });

  it('lets go of every held canvas when the Universe goes', () => {
    const back = createContextReturn();
    const lost = canvas();
    back.hold(lost);
    back.release();
    restore(lost);
    const retry = jest.fn();
    back.watch(pageStub().page, retry);
    expect(retry).not.toHaveBeenCalled();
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
