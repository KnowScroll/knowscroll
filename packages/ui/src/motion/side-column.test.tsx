import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { SideColumn } from './index';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** The library types this helper for the web, where it does nothing; on native it reads the style of the last frame. */
const styleNow = getAnimatedStyle as unknown as (piece: unknown) => Readonly<Record<string, unknown>>;
const now = () => styleNow(screen.getByTestId('column', { includeHiddenElements: true }));
const pass = (time: number) => act(() => jest.advanceTimersByTime(time));

function Page({ from }: { readonly from: boolean }) {
  const [show, setShow] = useState(from);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="turn" onPress={() => setShow(!show)} />
      <SideColumn show={show} width={360} testID="column">
        <Text>the list</Text>
      </SideColumn>
    </>
  );
}
const on = (node: React.ReactElement, reducedMotion = false) => (
  <DisplayProvider value={{ width: 1440, textScale: 1, reducedMotion }}>{node}</DisplayProvider>
);
const turn = () => fireEvent.press(screen.getByRole('button', { name: 'turn' }));

describe('a column at the side that can be put away', () => {
  it('is there at once when the page opens with it', async () => {
    await render(on(<Page from />));
    expect(now()).toMatchObject({ width: 360, opacity: 1 });
  });

  it('is not there at all when the page opens without it', async () => {
    await render(on(<Page from={false} />));
    expect(screen.queryByText('the list')).toBeNull();
  });

  it('gives its room back bit by bit, takes no press on the way, and is gone then', async () => {
    await render(on(<Page from />));
    await turn();
    await pass(120);
    const between = now()['width'] as number;
    expect(between).toBeGreaterThan(0);
    expect(between).toBeLessThan(360);
    expect(screen.getByTestId('column', { includeHiddenElements: true }).props.pointerEvents).toBe('none');
    await pass(400);
    expect(screen.queryByText('the list')).toBeNull();
  });

  it('takes its room bit by bit when it is brought back', async () => {
    await render(on(<Page from={false} />));
    await turn();
    await pass(60);
    const between = now()['width'] as number;
    expect(between).toBeGreaterThan(0);
    expect(between).toBeLessThan(360);
    await pass(600);
    expect(now()).toMatchObject({ width: 360, opacity: 1 });
  });

  it('opens again when it is brought back while it was leaving', async () => {
    await render(on(<Page from />));
    await turn();
    await pass(100);
    await turn();
    await pass(700);
    expect(now()).toMatchObject({ width: 360, opacity: 1 });
  });

  it('only fades under reduced motion: its room is there, or gone, at once', async () => {
    await render(on(<Page from />, true));
    await turn();
    await pass(60);
    expect(now()['width']).toBe(360);
    await pass(200);
    expect(screen.queryByText('the list')).toBeNull();
    await turn();
    expect(now()).toMatchObject({ width: 360 });
    await pass(200);
    expect(now()).toMatchObject({ width: 360, opacity: 1 });
  });
});
