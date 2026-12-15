import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '../display/display';
import { PlusMenu, type PlusMenuProps } from './plus-menu';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const pass = (time: number) => act(() => jest.advanceTimersByTime(time));
const share = jest.fn();
const start = jest.fn();
beforeEach(() => {
  share.mockClear();
  start.mockClear();
});
const menu = (props: Partial<PlusMenuProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
    <PlusMenu
      visible
      label="Share or start"
      from={{ x: 12, y: 700, size: 46 }}
      onClose={() => undefined}
      rows={[
        {
          icon: 'share',
          label: 'Share a Reel or Scroll',
          detail: 'Send something from Keep or Explore',
          onPress: share,
        },
        { icon: 'branch', label: 'Start a thread', detail: 'Read a series with Ravi, part by part', onPress: start },
      ]}
      testID="plus"
      {...props}
    />
  </DisplayProvider>
);

describe('PlusMenu', () => {
  it('is a menu of what can be added, each with what it does', async () => {
    await render(menu());
    expect(screen.getByLabelText('Share or start')).toHaveProp('role', 'menu');
    const row = screen.getByRole('menuitem', { name: 'Share a Reel or Scroll' });
    expect(row).toHaveProp('accessibilityHint', 'Send something from Keep or Explore');
    expect(screen.getByText('Read a series with Ravi, part by part')).toBeOnTheScreen();
  });

  it('stands over the button that opened it, from its left edge', async () => {
    await render(menu());
    // The test window is 1334 high: 18 px of air between the menu and the button.
    expect(screen.getByTestId('plus')).toHaveStyle({ left: 12, bottom: 1334 - 700 + 18 });
  });

  it('closes first, and does what was picked once it has gone', async () => {
    const onClose = jest.fn();
    const view = await render(menu({ onClose }));
    await pass(500);
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Start a thread' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    await view.rerender(menu({ onClose, visible: false }));
    await pass(600);
    expect(screen.queryByLabelText('Share or start')).toBeNull();
    expect(start).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled();
  });

  it('does nothing when it is closed without a pick, though one was picked the last time', async () => {
    const view = await render(menu());
    await pass(500);
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Start a thread' }));
    await view.rerender(menu({ visible: false }));
    await pass(600);
    await view.rerender(menu());
    await pass(500);
    await view.rerender(menu({ visible: false }));
    await pass(600);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('closes from beside it and from the platform’s Back', async () => {
    const onClose = jest.fn();
    await render(menu({ onClose }));
    await fireEvent.press(screen.getByTestId('plus-scrim', { includeHiddenElements: true }));
    await fireEvent(screen.getByTestId('plus-modal'), 'requestClose');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
