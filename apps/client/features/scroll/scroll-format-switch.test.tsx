import type { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import document from '@knowscroll/scroll-model/fixtures/seasons-v3-ci.json';
import { DisplayProvider } from '@knowscroll/ui';
import { ScrollScreen } from './scroll-screen';

// The real screen and the real read of the exposure context. Only opening the Scroll, the router and the server are
// fixtures. The Scroll served is in the format the app writes today (`document` above): a new format changes that
// import and `mockScroll`, and nothing that is asserted (#1130).

const SCROLL = '0199a000-0000-7000-8000-0000000000a1';
const REEL = '0199a000-0000-7000-8000-0000000000a2';
const EXPOSURE = '0199a000-0000-7000-8000-0000000000e1';
let mockScroll: object;
let mockScope: AccountScope;
const mockPush = jest.fn();
const mockSession = { start: jest.fn(), dispose: jest.fn() };

jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: { status: 'signed_in', scope: mockScope } }),
  useAccountScopeIfPresent: () => ({ state: { status: 'signed_in', scope: mockScope } }),
}));
jest.mock('./use-scroll-session', () => ({
  useScrollSession: () => ({ session: mockSession, state: { status: 'ready', reader: 'folio', scroll: mockScroll } }),
}));
jest.mock('../diagnostics/evidence-panel', () => ({ EvidencePanel: () => null }));
jest.mock('../../platform/command-id', () => ({ newCommandId: () => '0199a000-0000-7000-8000-0000000000c1' }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<{ useEffect: typeof useEffect }>('react').useEffect(effect, [effect]),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ assetId: '0199a000-0000-7000-8000-0000000000a1' }),
  useRouter: () => ({ canGoBack: () => false, push: mockPush, back: jest.fn(), replace: jest.fn() }),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** What the server admitted around the opened Scroll: a Reel of the same subject, ready. */
const context = {
  exposureId: EXPOSURE,
  assetId: SCROLL,
  assetRevision: 1,
  revision: 1,
  actions: { saved: false, liked: false, hidden: false },
  variants: [{ kind: 'reel', status: 'ready', assetId: REEL, assetRevision: 1 }],
  continuations: {
    seriesPrevious: { status: 'unavailable', reason: 'series_boundary' },
    seriesNext: { status: 'unavailable', reason: 'series_boundary' },
    related: { status: 'unavailable', reason: 'no_related_ready' },
  },
};

it('opens the Reel of the same subject from the format switch of a Scroll opened by its address', async () => {
  const paths: string[] = [];
  mockScroll = {
    exposureId: EXPOSURE,
    assetId: SCROLL,
    assetRevision: 1,
    recordingGeneration: 1,
    recordingSessionId: '0199a000-0000-7000-8000-0000000000d1',
    document,
  };
  mockScope = createAccountScope({
    account: { accountId: SCROLL, universeId: EXPOSURE, privacyEpoch: 1, email: 'fixture@scroll.test' },
    baseUrl: 'https://fixture.scroll.test',
    store: memoryStore(),
    authorization: () => undefined,
    fetch: (request) => {
      const path = new URL(request.url).pathname;
      paths.push(path);
      return Promise.resolve(path.endsWith('/context') ? json(context) : json({}, 404));
    },
  });
  const app = await render(
    <QueryClientProvider client={mockScope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <ScrollScreen />
      </DisplayProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Reel' })).not.toBeDisabled());
  await fireEvent.press(screen.getByRole('radio', { name: 'Reel' }));
  expect(mockPush).toHaveBeenCalledWith(`/reel/${REEL}`);
  // Choosing a format opens and activates nothing by itself: the Reel's own address does that.
  expect(paths.filter((path) => /\/experience\/(open|activate)$/.test(path))).toEqual([]);
  await app.unmount();
  mockScope.end();
});
