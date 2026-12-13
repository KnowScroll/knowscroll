/**
 * Web (jest-expo/web, jsdom): the page's safe-area insets reach every screen's `useSafeAreaInsets()`. jsdom has no `env()`,
 * so the computed padding is stood in for; the real values are read in a browser with an emulated notch
 * (`/gallery-space?scene=voyage&surface=1`, Chromium's `Emulation.setSafeAreaInsetsOverride`).
 */
import { act } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';
import { PageSafeArea, pointsOf, readPageInsets, sameInsets } from './page-safe-area.web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let padding = { top: '', right: '', bottom: '', left: '' };
beforeEach(() => {
  padding = { top: '', right: '', bottom: '', left: '' };
  jest.spyOn(window, 'getComputedStyle').mockImplementation(
    () =>
      ({
        paddingTop: padding.top,
        paddingRight: padding.right,
        paddingBottom: padding.bottom,
        paddingLeft: padding.left,
      }) as CSSStyleDeclaration,
  );
});
afterEach(() => jest.restoreAllMocks());

const seen: unknown[] = [];
function Probe() {
  seen.push(useSafeAreaInsets());
  return null;
}

describe('the page’s safe-area insets', () => {
  it('reads a length as whole points, and anything that is not one as none', () => {
    expect(pointsOf('59px')).toBe(59);
    expect(pointsOf('20.4px')).toBe(20);
    expect(pointsOf('0px')).toBe(0);
    expect(pointsOf('')).toBe(0);
    expect(pointsOf('auto')).toBe(0);
    expect(pointsOf(undefined)).toBe(0);
  });

  it('is zero on every side where there is no notch, and leaves nothing in the page', () => {
    expect(readPageInsets()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(document.body.children).toHaveLength(0);
  });

  it('reads each side from the page', () => {
    padding = { top: '0px', right: '59px', bottom: '21px', left: '59px' };
    expect(readPageInsets()).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });
    expect(sameInsets(readPageInsets(), readPageInsets())).toBe(true);
  });

  it('gives every screen the page’s insets, and the new ones when the window turns', () => {
    seen.length = 0;
    padding = { top: '59px', right: '0px', bottom: '34px', left: '0px' };
    const root = createRoot();
    act(() =>
      root.render(
        <PageSafeArea>
          <Probe />
        </PageSafeArea>,
      ),
    );
    expect(seen[seen.length - 1]).toEqual({ top: 59, right: 0, bottom: 34, left: 0 });
    padding = { top: '0px', right: '59px', bottom: '21px', left: '59px' };
    const frames: FrameRequestCallback[] = [];
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    act(() => {
      // A burst of events is one read, on the next frame.
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('orientationchange'));
    });
    expect(frames).toHaveLength(1);
    expect(seen[seen.length - 1]).toEqual({ top: 59, right: 0, bottom: 34, left: 0 });
    act(() => frames[0]!(0));
    expect(seen[seen.length - 1]).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });
    act(() => root.unmount());
  });
});
