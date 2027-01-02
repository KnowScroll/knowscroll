/** Web (jest-expo/web, jsdom): a sheet closes first, and what the person chose in it opens after its Back, never before. */
import { closeThen, onceGone } from './close-then';

describe('closeThen (web)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('closes the sheet at once and opens the screen only once the sheet’s Back has landed', () => {
    const order: string[] = [];
    closeThen(
      () => order.push('close'),
      () => order.push('open'),
    );
    // The sheet is closed, the screen is not opened yet: opening now would be popped by the sheet's Back.
    expect(order).toEqual(['close']);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(order).toEqual(['close', 'open']);
  });

  it('opens a screen with a field once the sheet has gone and its Back has landed, whichever is last', () => {
    const run = jest.fn();
    const close = jest.fn();
    const gone = onceGone(close, run);
    expect(close).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(run).not.toHaveBeenCalled();
    gone();
    expect(run).toHaveBeenCalledTimes(1);

    const late = jest.fn();
    onceGone(close, late)();
    expect(late).not.toHaveBeenCalled();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('opens the screen after a short delay when the Back never reports', () => {
    const run = jest.fn();
    closeThen(() => undefined, run);
    jest.advanceTimersByTime(399);
    expect(run).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
