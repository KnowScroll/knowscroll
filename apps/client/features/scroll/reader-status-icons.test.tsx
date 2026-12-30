import type * as React from 'react';
import { act, render } from '@testing-library/react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import type * as Ui from '@knowscroll/ui';
import { DisplayProvider, type StoryReaderProps } from '@knowscroll/ui';
import { MadeToOrderContext } from '../../providers/made-to-order';
import { openedSample } from './opened-scroll.fixture';
import { ScrollReaderSurface } from './scroll-reader-surface';

jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
let mockSays: StoryReaderProps['onPaleTop'];
jest.mock('@knowscroll/ui', () => ({
  ...jest.requireActual<typeof Ui>('@knowscroll/ui'),
  StoryReader: ({ onPaleTop }: StoryReaderProps) => {
    mockSays = onPaleTop;
    return null;
  },
}));

it('takes light icons over an open Scroll, and dark ones while its picture is pale behind them', async () => {
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <MadeToOrderContext.Provider value="off">
        <ScrollReaderSurface scroll={openedSample} moves={{ universe: jest.fn(), back: jest.fn() }} />
      </MadeToOrderContext.Provider>
    </DisplayProvider>,
  );
  expect(setStatusBarStyle).toHaveBeenLastCalledWith('light');
  await act(() => mockSays?.(true));
  expect(setStatusBarStyle).toHaveBeenLastCalledWith('dark');
  await act(() => mockSays?.(false));
  expect(setStatusBarStyle).toHaveBeenLastCalledWith('light');
});
