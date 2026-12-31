import type * as React from 'react';
import type { ReactElement } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import type { AccountScopeState } from '@knowscroll/client-core';
import { conversation, id, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { ConversationsScreen } from '../conversations/conversations-screen';
import { useBanners } from '../notices/use-banners';
import { useMatchInvites } from '../rooms/use-matching';
import { useRoomList } from '../rooms/use-room';
import { ShareSheetContent } from '../sharing/share-sheet-content';
import { without } from './access.fixture';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
let mockAccount: AccountScopeState;
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: mockAccount, manager: { refresh: jest.fn() } }),
  useAccountInitial: () => undefined,
}));
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

type Server = ReturnType<typeof talkServer>;

async function show(server: Server, access: AccountAccess, children: ReactElement) {
  mockAccount = { status: 'signed_in', scope: server.scope };
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
        <DevicePreferencesProvider>
          <AccountAccessForTest value={access}>{children}</AccountAccessForTest>
        </DevicePreferencesProvider>
      </DisplayProvider>
    </QueryClientProvider>,
  );
}

async function finish(server: Server) {
  await screen.unmount();
  server.scope.end();
}

/** Every read of Talk that the app repeats by itself, wherever the person is. */
function Asking({ scope }: { readonly scope: Server['scope'] }) {
  useBanners(scope, { open: undefined, list: false, reading: false });
  useRoomList(scope);
  useMatchInvites(scope);
  return null;
}

const NOTHING_OF_TALK = without({ talk: 'coming', threads: 'hidden', rooms: 'hidden' });

describe('a person without Talk', () => {
  afterEach(() => jest.useRealTimers());

  it('asks nothing for chats, threads, rooms and notices, now or half a minute later', async () => {
    jest.useFakeTimers();
    const later = () => act(() => jest.advanceTimersByTimeAsync(61_000));
    const server = talkServer();
    await show(server, NOTHING_OF_TALK, <Asking scope={server.scope} />);
    await later();
    expect(server.requests).toEqual([]);
    await finish(server);

    // The same reads of somebody who has it all, or the empty list above would say nothing.
    const full = talkServer();
    await show(full, without({}), <Asking scope={full.scope} />);
    await later();
    expect(full.requests.length).toBeGreaterThan(4);
    await finish(full);
  });

  it('can only copy a link in the share sheet', async () => {
    const server = talkServer();
    const sheet = (
      <ShareSheetContent
        scope={server.scope}
        target={{ assetId: id(40), assetRevision: 2 }}
        title="The edge"
        kind="scroll"
        origin="https://app.fixture.test"
        onClose={jest.fn()}
        onOpenConversation={jest.fn()}
        onOpenThread={jest.fn()}
      />
    );
    await show(server, NOTHING_OF_TALK, sheet);
    const names = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);
    expect(names).toEqual(['Copy link / Share elsewhere', 'Cancel']);
    await finish(server);
  });
});

describe('a person with Talk and without rooms', () => {
  it('is not told that the list may be out of date: the rooms are not asked for, so nothing is refused', async () => {
    const server = talkServer();
    server.peerSays('hello');
    await show(server, without({ rooms: 'hidden' }), <ConversationsScreen />);
    expect(await screen.findByTestId(`talk-row-${conversation.conversationId}`)).toBeOnTheScreen();
    expect(screen.queryByText(/may be out of date/)).toBeNull();
    expect(server.requests.filter(({ path }) => path.startsWith('/v1/rooms'))).toEqual([]);
    await finish(server);
  });
});
