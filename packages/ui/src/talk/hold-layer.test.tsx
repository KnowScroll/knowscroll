import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { DisplayProvider } from '../display/display';
import { HoldLayer, type HoldHandle, type HoldLayerProps } from './hold-layer';
import { MenuList, MenuRow } from './talk-menu';

const message = { x: 16, y: 400, width: 237, height: 45 };
const landing = { x: 24, y: 440, size: 24 };

describe('HoldLayer', () => {
  const onClose = jest.fn();
  const onPick = jest.fn();
  const onReply = jest.fn();
  beforeEach(() => {
    jest.useFakeTimers();
    for (const call of [onClose, onPick, onReply]) call.mockClear();
  });
  afterEach(() => jest.useRealTimers());
  const pass = (time: number) => act(() => jest.advanceTimersByTime(time));

  const layer = (more: Partial<HoldLayerProps> = {}, reducedMotion = true) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>
      <HoldLayer
        at={message}
        title="Message options"
        align="start"
        message={<Text>the held message</Text>}
        held={new Set()}
        onPick={onPick}
        onClose={onClose}
        {...more}
      >
        <MenuList>
          <MenuRow icon="reply" label="Reply" keyHint="R" onPress={onReply} />
          <MenuRow icon="flag" label="Report" danger onPress={() => undefined} />
          <MenuRow icon="question" label="Challenge" detail="Rook is resting for now" disabled onPress={onReply} />
          <MenuRow icon="mention" label="Ask Vega about this" hint="Vega explains it." onPress={() => undefined} />
        </MenuList>
      </HoldLayer>
    </DisplayProvider>
  );
  const hidden = { includeHiddenElements: true };

  it('is a dialog with the message, the five reactions and the actions', async () => {
    await render(layer());
    expect(screen.getByLabelText('Message options')).toHaveProp('role', 'dialog');
    expect(screen.getByText('the held message')).toBeOnTheScreen();
    expect(screen.getAllByRole('togglebutton')).toHaveLength(5);
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Reply' }));
    expect(onReply).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('menuitem', { name: 'Reply' })).toHaveProp('accessibilityHint', 'Key R');
  });

  it('has rows that say more to a screen reader, and rows that are off and say why', async () => {
    await render(layer());
    expect(screen.getByRole('menuitem', { name: 'Ask Vega about this' })).toHaveProp(
      'accessibilityHint',
      'Vega explains it.',
    );
    expect(screen.queryByText('Vega explains it.')).toBeNull();
    const off = screen.getByRole('menuitem', { name: 'Challenge, Rook is resting for now' });
    expect(off).toBeDisabled();
    expect(screen.getByText('Rook is resting for now')).toBeOnTheScreen();
    await fireEvent.press(off);
    expect(onReply).not.toHaveBeenCalled();
  });

  it('is nothing while no message is held', async () => {
    await render(layer({ at: undefined }));
    expect(screen.queryByLabelText('Message options')).toBeNull();
  });

  it('has no reactions where nothing can be said any more', async () => {
    await render(layer({ held: undefined, onPick: undefined }));
    expect(screen.queryByTestId('reaction-picker')).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Reply' })).toBeOnTheScreen();
  });

  it('lets the chat come back before it closes, when the dimmed chat is tapped', async () => {
    await render(layer());
    await fireEvent.press(screen.getByTestId('hold-scrim', hidden));
    expect(onClose).not.toHaveBeenCalled();
    await pass(600);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('says at once that the chat is coming back, so the message itself can be shown under its copy', async () => {
    const onLeave = jest.fn();
    await render(layer({ onLeave }, false));
    expect(onLeave).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Spark' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('comes back once, however many things ask for it', async () => {
    const onLeave = jest.fn();
    const menu = createRef<HoldHandle>();
    await render(layer({ onLeave, ref: menu }));
    await fireEvent.press(screen.getByTestId('hold-scrim', hidden));
    await act(() => menu.current?.leave());
    expect(onLeave).toHaveBeenCalledTimes(1);
    await pass(600);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('scrolls its actions where the window is too low for them, and not elsewhere', async () => {
    const measured = { nativeEvent: { layout: { x: 0, y: 0, width: 270, height: 2000 } } };
    await render(layer());
    expect(screen.queryByTestId('hold-actions-scroll')).toBeNull();
    await fireEvent(screen.getByRole('menuitem', { name: 'Reply' }), 'layout', measured);
    expect(screen.getByTestId('hold-actions-scroll')).toBeOnTheScreen();
    expect(screen.getByRole('menuitem', { name: 'Report' })).toBeOnTheScreen();
  });

  it('dims only the chat’s own column beside a list and a panel', async () => {
    await render(layer({ column: { x: 456, y: 0, width: 596, height: 900 } }));
    expect(screen.getByTestId('hold-dim', hidden)).toHaveStyle({ left: 456, top: 0, width: 596, height: 900 });
  });

  describe('with a finger still down', () => {
    const picker = () => {
      const { left, top } = StyleSheet.flatten(screen.getByTestId('hold-picker').props.style as object) as {
        left: number;
        top: number;
      };
      return { left, top };
    };
    async function holding(reducedMotion = true) {
      const handle = createRef<HoldHandle>();
      await render(layer({ ref: handle }, reducedMotion));
      const { left, top } = picker();
      const over = (index: number) => ({ x: left + 10 + index * 58 + 27, y: top + 34 });
      return { handle, over };
    }

    it('shows the name of the one it slides to, and picks it when it lifts', async () => {
      const { handle, over } = await holding();
      await act(() => handle.current?.moveTo(over(1)));
      expect(screen.getByText('Mind blown', hidden)).toBeOnTheScreen();
      await act(() => handle.current?.moveTo(over(3)));
      expect(screen.getByText('Heart', hidden)).toBeOnTheScreen();
      await act(() => handle.current?.letGo());
      expect(onPick).toHaveBeenCalledWith('heart');
    });

    it('stays open when it lifts anywhere else', async () => {
      const { handle } = await holding();
      await act(() => handle.current?.moveTo({ x: 100, y: 700 }));
      await act(() => handle.current?.letGo());
      await pass(600);
      expect(onPick).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it('sends a new reaction flying to its chip, and closes when it has landed', async () => {
    const { rerender } = await render(layer({}, false));
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
    expect(onPick).toHaveBeenCalledWith('heart');
    expect(onClose).not.toHaveBeenCalled();
    await rerender(layer({ landing }, false));
    expect(screen.getByTestId('flying-reaction', hidden)).toBeOnTheScreen();
    await pass(800);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes by itself when the chip never gets a place', async () => {
    await render(layer({}, false));
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
    await pass(1200);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes without a flight when one is taken back, or when motion is reduced', async () => {
    const { rerender } = await render(layer({ held: new Set(['heart'] as const) }, false));
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
    await rerender(layer({ landing, held: new Set(['heart'] as const) }, false));
    expect(screen.queryByTestId('flying-reaction', hidden)).toBeNull();
    await pass(600);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not fly when motion is reduced', async () => {
    const { rerender } = await render(layer());
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Spark' }));
    await rerender(layer({ landing }));
    expect(screen.queryByTestId('flying-reaction', hidden)).toBeNull();
    await pass(600);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('with all emoji behind the +', () => {
    const emoji = { picker: <Text>every emoji</Text>, width: 340, height: 436, sheet: false };

    it('opens them in the place of the five and the actions, and keeps the message', async () => {
      await render(layer({ emoji }));
      expect(screen.queryByText('every emoji')).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Any other emoji' }));
      expect(screen.getByText('every emoji')).toBeOnTheScreen();
      expect(screen.getByText('the held message')).toBeOnTheScreen();
      await pass(600);
      expect(screen.queryByTestId('reaction-picker', hidden)).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Reply' })).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('stands at the foot of a phone, as wide as it', async () => {
      await render(layer({ emoji: { ...emoji, width: 366, height: 400, sheet: true } }));
      await fireEvent.press(screen.getByRole('button', { name: 'Any other emoji' }));
      expect(screen.getByTestId('hold-emoji')).toHaveStyle({ left: 12, right: 12, bottom: 12 });
    });

    it('opens when a finger lets go on the +', async () => {
      const handle = createRef<HoldHandle>();
      await render(layer({ emoji, ref: handle }));
      const { left, top } = StyleSheet.flatten(screen.getByTestId('hold-picker').props.style as object) as {
        left: number;
        top: number;
      };
      await act(() => handle.current?.moveTo({ x: left + 10 + 5 * 58 + 27, y: top + 34 }));
      await act(() => handle.current?.letGo());
      expect(screen.getByText('every emoji')).toBeOnTheScreen();
      expect(onPick).not.toHaveBeenCalled();
    });

    it('opens them too for one of the five that cannot be given now, and gives nothing', async () => {
      await render(layer({ emoji, canPick: (kind) => kind !== 'heart' }));
      await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
      expect(screen.getByText('every emoji')).toBeOnTheScreen();
      expect(onPick).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('goes with the rest when the chat comes back', async () => {
      const handle = createRef<HoldHandle>();
      await render(layer({ emoji, ref: handle }));
      await fireEvent.press(screen.getByRole('button', { name: 'Any other emoji' }));
      await act(() => handle.current?.leave());
      await pass(600);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('can only be picked from once', async () => {
    await render(layer({}, false));
    await fireEvent.press(screen.getByTestId('react-heart'));
    const spark = screen.queryByTestId('react-spark', hidden);
    if (spark !== null) await fireEvent.press(spark);
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});
