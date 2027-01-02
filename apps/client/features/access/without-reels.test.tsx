import type * as React from 'react';
import type * as Ui from '@knowscroll/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { encounterSessionFor } from '../encounter/use-encounter-session';
import { harness } from '../encounter/encounter-session.fixture';
import { SignedInExplore } from '../explore/explore-screen';
import { without } from './access.fixture';

jest.mock('expo-video', () => ({ VideoView: 'VideoView', useVideoPlayer: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));
jest.mock('@knowscroll/ui', () => ({
  ...jest.requireActual<typeof Ui>('@knowscroll/ui'),
  ReelPlayer: (props: Ui.ReelPlayerProps) =>
    typeof props.children === 'function'
      ? props.children({
          positionMs: 0,
          durationMs: props.durationMs,
          playing: false,
          status: 'ready',
          muted: false,
          toggleMuted: () => undefined,
        })
      : props.children,
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ canGoBack: () => false, back: jest.fn(), navigate: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

/** Explore on a Reel, for a person whose access the server changes meanwhile. */
async function onAReel() {
  // Only a foreground Explore activates an offer.
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  const h = harness();
  const explore = (access: AccountAccess) => (
    <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
      <QueryClientProvider client={h.scope.queryClient}>
        <AccountAccessForTest value={access}>
          <SignedInExplore scope={h.scope} />
        </AccountAccessForTest>
      </QueryClientProvider>
    </DisplayProvider>
  );
  await render(explore(without({})));
  await screen.findByRole('button', { name: 'Your Universe' });
  return {
    h,
    give: (sights: Parameters<typeof without>[0]) => screen.rerender(explore(without(sights))),
    asked: () => h.calls.filter(({ path }) => path === '/v1/experience/activate').length,
  };
}

it('takes the buttons of a closed feature off a Reel, and moves on to a Scroll when Reels go', async () => {
  const { h, give, asked } = await onAReel();
  expect(screen.getByLabelText('Format of this explanation')).toBeOnTheScreen();

  await give({ universe: 'coming' });
  expect(screen.queryByRole('button', { name: 'Your Universe' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Next topic' })).toBeOnTheScreen();

  const before = asked();
  h.setOffers(['scroll']);
  await give({ reels: 'hidden' });
  await waitFor(() => expect(asked()).toBe(before + 1));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Next topic' })).toBeNull());
  expect(screen.queryByLabelText('Format of this explanation')).toBeNull();
  await screen.unmount();
  h.scope.end();
});

it.each([
  ['is still being saved', false],
  ['could not be saved', true],
])('a Reel that %s goes at once when Reels go, and a Scroll comes', async (_, fails) => {
  const { h, give, asked } = await onAReel();
  let answer!: () => void;
  h.setActionGate(new Promise((resolve) => (answer = resolve)));
  h.setActionFailure(fails);
  await fireEvent.press(screen.getByRole('togglebutton', { name: 'Save' }));
  await waitFor(() => expect(h.calls.some(({ path }) => path === '/v1/actions')).toBe(true));

  const before = asked();
  h.setOffers(['scroll']);
  await give({ reels: 'hidden' });
  expect(screen.queryByLabelText('Reel progress')).toBeNull();
  expect(asked()).toBe(before);

  await act(() => answer());
  await waitFor(() => expect(asked()).toBe(before + 1));
  const { entry, actionFailed } = encounterSessionFor(h.scope).getState();
  expect(entry?.kind).toBe('scroll');
  expect(actionFailed).toBeFalsy();
  await screen.unmount();
  h.scope.end();
});

it.each([
  ['Reels stay away', false],
  ['Reels come back', true],
])(
  'a Reel whose own read says that it is gone is left by the person, also after a failed Save (%s)',
  async (_, back) => {
    const { h, give, asked } = await onAReel();
    const session = encounterSessionFor(h.scope);
    const reread = () =>
      act(() => h.scope.queryClient.invalidateQueries({ queryKey: h.scope.queryKey('encounter', 'context') }));
    let answer!: () => void;
    h.setActionGate(new Promise((resolve) => (answer = resolve)));
    h.setActionFailure(true);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Save' }));
    await waitFor(() => expect(h.calls.some(({ path }) => path === '/v1/actions')).toBe(true));

    const before = asked();
    h.setOffers(['scroll']);
    h.setContextNotFound(true);
    await give({ reels: 'hidden' });
    await reread();
    await waitFor(() => expect(session.getState().phase).toBe('revoked'));
    h.setContextNotFound(false);
    if (back) {
      await give({});
      await reread();
    }
    await act(() => answer());
    await waitFor(() => expect(session.getState().actionFailed).toBe(true));
    expect(asked()).toBe(before);
    await fireEvent.press(screen.getByRole('button', { name: 'Next subject' }));
    await waitFor(() => expect(asked()).toBe(before + 1));
    await waitFor(() => expect(session.getState().entry?.kind).toBe('scroll'));
    await screen.unmount();
    h.scope.end();
  },
);

it('a failed Save still holds the person on a Reel that is there', async () => {
  const { h, asked } = await onAReel();
  const session = encounterSessionFor(h.scope);
  h.setActionFailure(true);
  await fireEvent.press(screen.getByRole('togglebutton', { name: 'Save' }));
  await waitFor(() => expect(session.getState().actionFailed).toBe(true));
  const before = asked();
  expect(session.open({ kind: 'discover' })).toBe(false);
  expect(session.getState()).toMatchObject({ phase: 'active', actionFailed: true });
  expect(asked()).toBe(before);
  await screen.unmount();
  h.scope.end();
});
