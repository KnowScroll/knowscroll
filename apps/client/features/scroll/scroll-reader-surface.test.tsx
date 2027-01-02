import { fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider, Text } from '@knowscroll/ui';
import { MadeToOrderContext, type MadeToOrderState } from '../../providers/made-to-order';
import { useIsReading } from './reading-now';
import type { ReaderMoves } from './reader-surface-props';
import { openedSample } from './opened-scroll.fixture';
import { ScrollReaderSurface } from './scroll-reader-surface';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));

/**
 * Ask from here is a way into a Scroll made to order, so the reader offers it only while the API says those are on (D-436).
 * Every other row of the ••• sheet stays, and the sheet closes up without a gap where Ask was.
 */
const moves = (over: Partial<ReaderMoves> = {}): ReaderMoves => ({
  universe: jest.fn(),
  back: jest.fn(),
  ask: jest.fn(),
  makeScroll: jest.fn(),
  ...over,
});

async function show(state: MadeToOrderState, over: Partial<ReaderMoves> = {}) {
  const given = moves(over);
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <MadeToOrderContext.Provider value={state}>
        <ScrollReaderSurface scroll={openedSample} moves={given} />
      </MadeToOrderContext.Provider>
    </DisplayProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'More', hidden: true }));
  return given;
}

it('tells the rest of the app that somebody is reading, and not while something else is over it', async () => {
  const Told = () => <Text variant="meta">{useIsReading() ? 'reading' : 'not reading'}</Text>;
  const tree = (shown: boolean, paused: boolean) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <MadeToOrderContext.Provider value="off">
        <Told />
        {shown ? <ScrollReaderSurface scroll={openedSample} moves={moves()} paused={paused} /> : null}
      </MadeToOrderContext.Provider>
    </DisplayProvider>
  );
  await render(tree(true, false));
  expect(screen.getByText('reading')).toBeOnTheScreen();
  await screen.rerender(tree(true, true));
  expect(screen.getByText('not reading')).toBeOnTheScreen();
  await screen.rerender(tree(true, false));
  await screen.rerender(tree(false, false));
  expect(screen.getByText('not reading')).toBeOnTheScreen();
});

describe('the ••• sheet and the made-to-order switch', () => {
  it('has the Ask about this row, first, while the switch is on', async () => {
    const given = await show('on');
    const ask = screen.getByTestId('more-ask');
    expect(ask).toHaveAccessibleName('Ask about this');
    await fireEvent.press(ask);
    expect(given.ask).toHaveBeenCalledTimes(1);
  });

  for (const state of ['off', 'unknown'] as const)
    it(`has no Ask about this row while the switch is ${state}, and keeps the rows that are not made to order`, async () => {
      await show(state);
      expect(screen.queryByTestId('more-ask')).toBeNull();
      expect(screen.queryByTestId('more-ask-detail')).toBeNull();
      expect(screen.getByTestId('more-text-version')).toBeOnTheScreen();
      expect(screen.getByTestId('more-report')).toBeOnTheScreen();
    });
});
