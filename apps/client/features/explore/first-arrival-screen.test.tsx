import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScopeState } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { FirstArrivalScreen } from './first-arrival-screen';

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
const mockRefresh = jest.fn(() => Promise.resolve());
let mockState: AccountScopeState;
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: mockState, manager: { refresh: mockRefresh } }),
  useAccountInitial: () => undefined,
}));
const open = (state: AccountScopeState) => {
  mockState = state;
  return render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <FirstArrivalScreen />
    </DisplayProvider>,
  );
};

describe('the first page of Explore', () => {
  it('asks nobody to sign in while the server cannot say who is signed in', async () => {
    await open({ status: 'unavailable' });
    expect(screen.queryByText(/sign in/i)).toBeNull();
    expect(screen.getByText('Can’t reach KnowScroll. This page tries again by itself.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('leads somebody who is signed out to the sign-in page', async () => {
    await open({ status: 'signed_out', reason: 'none' });
    expect(screen.getByText(/^Sign in to discover/)).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeOnTheScreen();
  });
});
