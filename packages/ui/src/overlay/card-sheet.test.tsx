import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { CardSheet, type CardSheetProps } from './card-sheet';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const pass = (time: number) => act(() => jest.advanceTimersByTime(time));
const sheet = (props: Partial<CardSheetProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
    <CardSheet visible label="Ravi Menon" onClose={() => undefined} testID="card" {...props}>
      <Text>Shared here</Text>
    </CardSheet>
  </DisplayProvider>
);
const finger = (y: number) => ({ nativeEvent: { touches: [{ pageX: 190, pageY: y }] } });
const drag = async (by: number, time = 400) => {
  const top = screen.getByTestId('card-drag');
  await fireEvent(top, 'touchStart', finger(300));
  await fireEvent(top, 'touchMove', finger(300 + by / 2));
  await pass(time);
  await fireEvent(top, 'touchMove', finger(300 + by));
  await fireEvent(top, 'touchEnd', { nativeEvent: { touches: [] } });
};
/** How far the finger has pulled the card down. */
const pulled = () => {
  const { transform = [] } = (
    getAnimatedStyle as unknown as (piece: unknown) => { transform?: Record<string, number>[] }
  )(screen.getByTestId('card-paper'));
  return transform[0]?.['translateY'] ?? 0;
};

describe('CardSheet', () => {
  it('is a dialog with its name, and nothing before it is opened', async () => {
    const view = await render(sheet({ visible: false }));
    expect(screen.queryByText('Shared here')).toBeNull();
    await view.rerender(sheet());
    expect(screen.getByLabelText('Ravi Menon')).toHaveProp('role', 'dialog');
    expect(screen.getByText('Shared here')).toBeOnTheScreen();
  });

  it('slides away before it goes, and then says once that it has gone', async () => {
    const onGone = jest.fn();
    const view = await render(sheet({ onGone }));
    await pass(500);
    await view.rerender(sheet({ onGone, visible: false }));
    await pass(100);
    expect(screen.getByText('Shared here')).toBeOnTheScreen();
    expect(onGone).not.toHaveBeenCalled();
    await pass(400);
    expect(screen.queryByText('Shared here')).toBeNull();
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('has left the screen when it says so, so what opens next finds the focus back where it was', async () => {
    let there: boolean | undefined;
    const onGone = () => {
      there = screen.queryByText('Shared here') !== null;
    };
    const view = await render(sheet({ onGone }));
    await pass(500);
    await view.rerender(sheet({ onGone, visible: false }));
    await pass(600);
    expect(there).toBe(false);
  });

  it('says nothing when the whole screen goes while it is open', async () => {
    const onGone = jest.fn();
    const view = await render(sheet({ onGone }));
    await pass(500);
    await view.unmount();
    expect(onGone).not.toHaveBeenCalled();
  });

  it('comes back when it is opened again while it leaves', async () => {
    const onGone = jest.fn();
    const view = await render(sheet({ onGone }));
    await pass(500);
    await view.rerender(sheet({ onGone, visible: false }));
    await pass(100);
    await view.rerender(sheet({ onGone }));
    await pass(1000);
    expect(screen.getByText('Shared here')).toBeOnTheScreen();
    expect(onGone).not.toHaveBeenCalled();
  });

  it('closes from its handle, the veil and the platform back', async () => {
    const onClose = jest.fn();
    await render(sheet({ onClose }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByTestId('card-scrim', { includeHiddenElements: true }));
    await fireEvent(screen.getByTestId('card-modal'), 'requestClose');
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('has a handle big enough for a finger', async () => {
    await render(sheet());
    // The web has no `hitSlop`, so the handle itself is 44 px high, though only its bar is seen.
    expect(screen.getByRole('button', { name: 'Close' })).toHaveStyle({ height: 44 });
  });

  it('has one Close when it has a title, and the title is a heading', async () => {
    await render(sheet({ title: 'Start a thread' }));
    expect(screen.getByRole('header', { name: 'Start a thread' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
  });

  it('has a foot that stays while what is above it scrolls', async () => {
    await render(sheet({ foot: <Text>Invite Kenji Mori</Text> }));
    expect(screen.getByTestId('card-foot')).toHaveTextContent('Invite Kenji Mori');
    expect(screen.getByTestId('card-rest')).not.toHaveTextContent(/Invite Kenji Mori/);
  });

  it('follows the finger down, and closes when it is pulled far enough', async () => {
    const onClose = jest.fn();
    await render(sheet({ onClose }));
    await pass(500);
    const top = screen.getByTestId('card-drag');
    await fireEvent(top, 'touchStart', finger(300));
    await fireEvent(top, 'touchMove', finger(350));
    await pass(20);
    expect(pulled()).toBe(50);
    await fireEvent(top, 'touchMove', finger(260));
    await pass(20);
    expect(pulled()).toBe(0);
    await fireEvent(top, 'touchMove', finger(390));
    await fireEvent(top, 'touchEnd', { nativeEvent: { touches: [] } });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on a short quick flick, and goes back after a short slow pull', async () => {
    const onClose = jest.fn();
    await render(sheet({ onClose }));
    await pass(500);
    await drag(40, 400);
    expect(onClose).not.toHaveBeenCalled();
    await pass(500);
    expect(pulled()).toBe(0);
    await drag(40, 30);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is not closed by a tap on its top', async () => {
    const onClose = jest.fn();
    await render(sheet({ onClose }));
    const top = screen.getByTestId('card-drag');
    await fireEvent(top, 'touchStart', finger(300));
    await fireEvent(top, 'touchEnd', { nativeEvent: { touches: [] } });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('tells what is drawn over it where the card will stand', async () => {
    const over = jest.fn(() => null);
    await render(sheet({ over }));
    expect(over).toHaveBeenLastCalledWith(undefined);
    await fireEvent(screen.getByTestId('card-paper'), 'layout', { nativeEvent: { layout: { height: 600 } } });
    // Jest's window is 750 by 1334: the card is as wide as a card gets, in the middle, on the bottom edge.
    expect(over).toHaveBeenLastCalledWith({ x: 95, y: 734, width: 560, height: 600 });
  });
});
