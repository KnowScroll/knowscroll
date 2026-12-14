import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { keepInPlace, useKeepInPlace, type Scrollable } from './keep-in-place';

/** A browser element that can be scrolled and says so, as a stage does when a focused button is brought into view. */
function fakeElement(): Scrollable & { scrollBy(top: number, left: number): void; listeners: number } {
  const heard = new Set<() => void>();
  const element = {
    scrollTop: 0,
    scrollLeft: 0,
    get listeners() {
      return heard.size;
    },
    addEventListener: (_type: 'scroll', listener: () => void) => void heard.add(listener),
    removeEventListener: (_type: 'scroll', listener: () => void) => void heard.delete(listener),
    scrollBy(top: number, left: number) {
      element.scrollTop += top;
      element.scrollLeft += left;
      for (const listener of [...heard]) listener();
    },
  };
  return element;
}

afterEach(() => jest.restoreAllMocks());

describe('a stage the browser scrolls (#995)', () => {
  it('is put back at 0, 0 by the scroll itself', () => {
    const element = fakeElement();
    keepInPlace(element);
    element.scrollBy(1461, 37);
    expect([element.scrollTop, element.scrollLeft]).toEqual([0, 0]);
    element.scrollBy(5, 0);
    expect(element.scrollTop).toBe(0);
  });

  it('is left alone once the guard is stopped', () => {
    const element = fakeElement();
    const stop = keepInPlace(element);
    stop();
    expect(element.listeners).toBe(0);
    element.scrollBy(300, 0);
    expect(element.scrollTop).toBe(300);
  });
});

describe('the hook that guards the stage in a ref', () => {
  const refTo = (element: Scrollable) => ({ current: element as never });

  it('resets a scroll on the web while active, and lets go on unmount', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const element = fakeElement();
    const { unmount } = await renderHook(() => useKeepInPlace(refTo(element), true));
    element.scrollBy(900, 0);
    expect(element.scrollTop).toBe(0);
    await unmount();
    expect(element.listeners).toBe(0);
  });

  it('does nothing when it is not active, nor off the web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const idle = fakeElement();
    await renderHook(() => useKeepInPlace(refTo(idle), false));
    expect(idle.listeners).toBe(0);
    jest.replaceProperty(Platform, 'OS', 'android');
    const native = fakeElement();
    await renderHook(() => useKeepInPlace(refTo(native), true));
    expect(native.listeners).toBe(0);
  });
});
