import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { Unfold, Wipe, type UnfoldProps } from './index';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** The library types this helper for the web, where it does nothing; on native it reads the style of the last frame. */
const styleNow = getAnimatedStyle as unknown as (piece: unknown) => Readonly<Record<string, unknown>>;
const now = () => styleNow(screen.getByTestId('piece', { includeHiddenElements: true }));
const pass = (time: number) => act(() => jest.advanceTimersByTime(time));
/** What is in it got this high. */
const high = (height: number) =>
  fireEvent(screen.getByTestId('piece', { includeHiddenElements: true }).children[0] as never, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });

function Piece({ from = true, ...props }: UnfoldProps & { readonly from?: boolean }) {
  const [show, setShow] = useState(from);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="turn" onPress={() => setShow(!show)} />
      <Unfold {...props} show={show} testID="piece">
        <Text>the card</Text>
      </Unfold>
    </>
  );
}
const on = (node: React.ReactElement, reducedMotion = false) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>{node}</DisplayProvider>
);
const turn = () => fireEvent.press(screen.getByRole('button', { name: 'turn' }));

describe('a piece that makes its own room', () => {
  it('opens from nothing to the height of what is in it', async () => {
    await render(on(<Piece above={10} />));
    expect(now()).toMatchObject({ height: 0, opacity: 0, marginTop: 0 });
    await high(300);
    await pass(100);
    const half = now()['height'] as number;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(300);
    await pass(500);
    expect(now()).toMatchObject({ height: 300, opacity: 1, marginTop: 10 });
  });

  it('is there at once when it was there already, and follows what is in it', async () => {
    await render(on(<Piece arrives={false} />));
    await high(300);
    expect(now()).toMatchObject({ height: 'auto', opacity: 1 });
    await high(200);
    await pass(60);
    const between = now()['height'] as number;
    expect(between).toBeGreaterThan(200);
    expect(between).toBeLessThan(300);
    await pass(500);
    expect(now()['height']).toBe(200);
    // Higher again, from where it is.
    await high(260);
    await pass(500);
    expect(now()['height']).toBe(260);
  });

  it('closes before it goes, and says once that it has gone', async () => {
    const onGone = jest.fn();
    await render(on(<Piece arrives={false} leaveFor={240} onGone={onGone} />));
    await high(300);
    await turn();
    await pass(120);
    const between = now()['height'] as number;
    expect(between).toBeGreaterThan(0);
    expect(between).toBeLessThan(300);
    expect(onGone).not.toHaveBeenCalled();
    await pass(300);
    expect(screen.queryByText('the card')).toBeNull();
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('opens again when it is shown while it was closing', async () => {
    const onGone = jest.fn();
    await render(on(<Piece arrives={false} onGone={onGone} />));
    await high(300);
    await turn();
    await pass(100);
    await turn();
    await pass(600);
    expect(now()).toMatchObject({ height: 300, opacity: 1 });
    expect(onGone).not.toHaveBeenCalled();
  });

  it('only fades under reduced motion: its height is there at once', async () => {
    await render(on(<Piece />, true));
    expect(now()).toMatchObject({ height: 'auto', opacity: 0 });
    await high(300);
    await pass(200);
    expect(now()).toMatchObject({ height: 'auto', opacity: 1 });
    await high(200);
    expect(now()['height']).toBe('auto');
    await turn();
    await pass(60);
    expect(now()['height']).toBe('auto');
    await pass(200);
    expect(screen.queryByText('the card')).toBeNull();
  });

  it('is as high as what is in it once motion is turned down, also while it was opening', async () => {
    const view = await render(on(<Piece />));
    await high(300);
    await pass(100);
    await view.rerender(on(<Piece />, true));
    await pass(200);
    expect(now()).toMatchObject({ height: 'auto', opacity: 1 });
  });
});

describe('a colour that wipes over', () => {
  const wipe = (props: { readonly arrives?: boolean } = {}) => <Wipe color="#14C79B" testID="piece" {...props} />;

  it('covers from left to right', async () => {
    await render(on(wipe()));
    expect(now()).toMatchObject({ width: '0%', opacity: 1 });
    await pass(200);
    const part = Number.parseFloat(String(now()['width']));
    expect(part).toBeGreaterThan(5);
    expect(part).toBeLessThan(100);
    await pass(500);
    expect(now()['width']).toBe('100%');
  });

  it('lies there at once when it was there already', async () => {
    await render(on(wipe({ arrives: false })));
    expect(now()).toMatchObject({ width: '100%', opacity: 1 });
  });

  it('only fades under reduced motion', async () => {
    await render(on(wipe(), true));
    expect(now()).toMatchObject({ width: '100%', opacity: 0 });
    await pass(200);
    expect(now()).toMatchObject({ width: '100%', opacity: 1 });
  });
});
