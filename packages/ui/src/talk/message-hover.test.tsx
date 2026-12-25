import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { renderOn } from '../test-support/render';
import { HoldRing } from './hold-ring';
import { MessageHover } from './message-hover';

describe('MessageHover', () => {
  const onOptions = jest.fn();
  const row = (menuOpen = false) => (
    <MessageHover
      side="start"
      label="Options for Ravi’s message"
      onOptions={onOptions}
      menuOpen={menuOpen}
      testID="row"
    >
      <Text>ohh. that’s the second bulge</Text>
    </MessageHover>
  );
  const shown = () =>
    (StyleSheet.flatten(screen.getByTestId('row-options').props.style as object) as { opacity: number }).opacity;
  const pointer = (type: string) => ({ nativeEvent: { pointerType: type } });

  it('shows ⋯ while the pointer is anywhere over the message or the button', async () => {
    await renderOn(row());
    expect(shown()).toBe(0);
    await fireEvent(screen.getByTestId('row'), 'pointerEnter', pointer('mouse'));
    expect(shown()).toBe(1);
    // The button is inside the same region, so the pointer does not leave it on the way there (#703).
    expect(screen.getByTestId('row')).toContainElement(screen.getByRole('button', { name: /^Options/ }));
    await fireEvent(screen.getByTestId('row'), 'pointerLeave', pointer('mouse'));
    expect(shown()).toBe(0);
  });

  it('does not show it for a finger', async () => {
    await renderOn(row());
    await fireEvent(screen.getByTestId('row'), 'pointerEnter', pointer('touch'));
    expect(shown()).toBe(0);
  });

  it('lets a finger through while it is out of sight, in a browser', async () => {
    const web = jest.replaceProperty(Platform, 'OS', 'web');
    await renderOn(row());
    expect(screen.getByTestId('row-options')).toHaveProp('pointerEvents', 'none');
    await fireEvent(screen.getByTestId('row'), 'pointerEnter', pointer('mouse'));
    expect(screen.getByTestId('row-options')).toHaveProp('pointerEvents', 'auto');
    web.restore();
  });

  it('shows it for the keyboard, and while its menu is open', async () => {
    const at = (menuOpen: boolean) => <DisplayProvider value={{ width: 1440 }}>{row(menuOpen)}</DisplayProvider>;
    const { rerender } = await render(at(false));
    const button = screen.getByRole('button', { name: 'Options for Ravi’s message' });
    await fireEvent(button, 'focus');
    expect(shown()).toBe(1);
    await fireEvent(button, 'blur');
    expect(shown()).toBe(0);
    // A click puts the focus there too, and it stays when the pointer goes.
    await fireEvent(button, 'focus', { target: { matches: () => false } });
    expect(shown()).toBe(0);
    await rerender(at(true));
    expect(shown()).toBe(1);
    await fireEvent.press(button);
    expect(onOptions).toHaveBeenCalledTimes(1);
  });
});

describe('HoldRing', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const hidden = { includeHiddenElements: true };
  const turn = (testID: string) => {
    const read = getAnimatedStyle as unknown as (piece: unknown) => { transform: { rotate: string }[] };
    return read(screen.getByTestId(testID, hidden)).transform[0]?.rotate;
  };

  it('fills while the finger rests, and is full when the menu opens', async () => {
    await renderOn(<HoldRing at={{ x: 120, y: 24 }} />, { reducedMotion: false });
    expect(turn('hold-ring-first')).toBe('0deg');
    await act(() => jest.advanceTimersByTime(400));
    expect(turn('hold-ring-first')).toBe('180deg');
    expect(turn('hold-ring-second')).toBe('180deg');
  });

  it('is only there, and does not turn, when motion is reduced', async () => {
    await renderOn(<HoldRing at={{ x: 120, y: 24 }} />, { reducedMotion: true });
    expect(turn('hold-ring-first')).toBe('180deg');
  });

  it('is decoration and lets the finger through', async () => {
    await renderOn(<HoldRing at={{ x: 120, y: 24 }} />);
    expect(screen.queryByTestId('hold-ring')).toBeNull();
    expect(screen.getByTestId('hold-ring', hidden)).toHaveProp('pointerEvents', 'none');
  });
});
