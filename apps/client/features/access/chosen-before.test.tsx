import type * as React from 'react';
import type { ReactElement } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest } from '../../providers/account-access';
import { RequestPanel } from '../requests/request-panel';
import { requestHarness } from '../requests/request-session.fixture';
import { SignedInSaved } from '../saved/saved-screen';
import { without } from './access.fixture';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

/** Shows the page to somebody with everything, and gives back how to take Reels away from them. */
async function shown(scope: AccountScope, page: ReactElement) {
  const tree = (sights: Parameters<typeof without>[0]) => (
    <QueryClientProvider client={scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <AccountAccessForTest value={without(sights)}>{page}</AccountAccessForTest>
      </DisplayProvider>
    </QueryClientProvider>
  );
  await render(tree({}));
  return () => screen.rerender(tree({ reels: 'hidden' }));
}

// What a person chose with a button that is gone could not be changed any more.
describe('a choice made before Reels were taken away', () => {
  it('no longer filters Keep', async () => {
    const asked: (string | null)[] = [];
    const account = {
      accountId: '0199a000-0000-7000-8000-000000000001',
      universeId: '0199a000-0000-7000-8000-000000000002',
      privacyEpoch: 1,
      email: 'keep@fixture.test',
    };
    const scope = createAccountScope({
      account,
      baseUrl: 'https://fixture.test',
      authorization: () => undefined,
      store: memoryStore(),
      fetch: (request) => {
        const filter = new URL(request.url).searchParams.get('filter');
        asked.push(filter);
        return Promise.resolve(
          Response.json({
            pagination: 'saved-page.v1',
            consistency: 'live',
            filter,
            limit: 20,
            scope: { accountId: account.accountId, privacyEpoch: 1 },
            continuation: { status: 'end' },
            revision: 1,
            items: [],
          }),
        );
      },
    });
    const takeReels = await shown(scope, <SignedInSaved scope={scope} />);
    await fireEvent.press(await screen.findByRole('togglebutton', { name: 'Reels' }));
    await waitFor(() => expect(asked.at(-1)).toBe('reel'));
    await takeReels();
    await waitFor(() => expect(asked.at(-1)).toBe('all'));
    await screen.unmount();
    scope.end();
  });

  it('is not asked for in a request', async () => {
    const h = requestHarness();
    const takeReels = await shown(h.scope, <RequestPanel session={h.session} onClose={jest.fn()} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Reel' }));
    expect(h.session.getState().format).toBe('reel');
    await takeReels();
    expect(h.session.getState().format).toBe('either');
    await screen.unmount();
    h.scope.end();
  });
});
