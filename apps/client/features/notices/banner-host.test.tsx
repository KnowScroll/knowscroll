import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, AppState, Platform, type AppStateStatus } from 'react-native';
import type { AccountScope, AccountScopeState } from '@knowscroll/client-core';
import type { DirectConversationSummary, Notice, ThreadSummary } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { defaultDevicePreferences, type DevicePreferences } from '../account/device-preferences';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { without } from '../access/access.fixture';
import { useReadingNow } from '../scroll/reading-now';
import { BannerHost } from './banner-host';

const mockPush = jest.fn();
let mockPathname = '/explore';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));
let mockAccount: AccountScopeState = { status: 'signed_out', reason: 'none' };
jest.mock('../../providers/account-scope', () => ({
  useAccountScopeIfPresent: () => ({ state: mockAccount, manager: { refresh: jest.fn() } }),
}));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [roomA, roomB] = [id(1), id(2)];
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${displayName.toLowerCase()}`,
  displayName,
});
const [omar, ravi, meera] = [person(30, 'Omar'), person(31, 'Ravi'), person(32, 'Meera')];
const said = (by: typeof ravi, sequence: number, text: string) => ({
  messageId: id(9000 + sequence),
  sequence,
  status: 'available' as const,
  author: by,
  recordedAt: new Date(Date.UTC(2026, 11, 16, 8, sequence)).toISOString(),
  body: { kind: 'text' as const, text },
});
/** A chat with one friend, whose last message is number `sequence`. */
const chat = (n: number, by: typeof ravi, sequence: number, text = 'hello', own: object = {}) =>
  ({
    conversation: { conversationId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    peer: by,
    latestMessageSequence: sequence,
    own: { readThroughSequence: 0, muted: false, ...own },
    lastMessage: said(by, sequence, text),
  }) as DirectConversationSummary;
const thread = (n: number, sequence: number, text: string) =>
  ({
    thread: { threadId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    name: 'Moon and tides',
    root: { status: 'unavailable', target: { assetId: id(5), assetRevision: 1 } },
    state: 'joined',
    ownPersonId: id(99),
    people: [meera],
    latestMessageSequence: sequence,
    own: { readThroughSequence: 0, muted: false },
    lastActivityAt: said(meera, sequence, text).recordedAt,
    lastMessage: said(meera, sequence, text),
  }) as unknown as ThreadSummary;
const mention = (n: number, patch: Partial<Notice> = {}): Notice => ({
  noticeId: id(100 + n),
  kind: 'mention',
  room: { roomId: roomA, name: 'Black Hole Hours' },
  discussionId: id(5),
  messageSequence: n,
  actor: omar,
  preview: '@Mira did Part 2 say how big the ring would look?',
  createdAt: '2026-12-16T08:05:00.000Z',
  ...patch,
});
const invite = (n: number, patch: Partial<Notice> = {}): Notice =>
  mention(n, {
    kind: 'match_invite',
    discussionId: undefined,
    messageSequence: undefined,
    actor: undefined,
    preview: undefined,
    ...patch,
  });

interface Talk {
  readonly chats: readonly DirectConversationSummary[];
  readonly threads: readonly ThreadSummary[];
  readonly notices: readonly Notice[];
}
/** Time goes by in small steps, as on a screen: what one step changes is there for the next. */
const pass = async (time: number) => {
  for (let left = time; left >= 0; left -= 50) await act(() => jest.advanceTimersByTimeAsync(Math.min(50, left)));
};
const hidden = { includeHiddenElements: true };
const banner = () => screen.queryByTestId('chat-banner', hidden);

/** The app, signed in, with Talk as it was when it opened; what comes after that arrives with `hear`. */
async function opened(
  first: Partial<Talk> = {},
  {
    preferences = {},
    broken = false,
    beside = null,
  }: { preferences?: Partial<DevicePreferences>; broken?: boolean; beside?: ReactNode } = {},
) {
  let talk: Talk = { chats: [], threads: [], notices: [], ...first };
  let fails = broken;
  let access: AccountAccess = without({});
  const markRead = jest.fn((_input: unknown) => Promise.resolve({ marked: 1 }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      notices: { read: () => Promise.resolve({ items: talk.notices }), markRead },
      conversations: {
        inbox: () =>
          fails
            ? Promise.reject(new Error('no connection'))
            : Promise.resolve({ status: 'ready', items: talk.chats, continuation: { kind: 'end' } }),
      },
      threads: { inbox: () => Promise.resolve({ items: talk.threads }) },
    },
  } as unknown as AccountScope;
  mockAccount = { status: 'signed_in', scope };
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <AccountAccessForTest value={access}>
        <DevicePreferencesProvider initial={{ ...defaultDevicePreferences, ...preferences }}>
          <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
            {beside}
            <BannerHost />
          </DisplayProvider>
        </DevicePreferencesProvider>
      </AccountAccessForTest>
    </QueryClientProvider>
  );
  const view = await render(tree());
  await pass(50);
  return {
    markRead,
    /** Talk is read again, as after a live hint, and the banner has come down. */
    hear: async (next: Partial<Talk>, { settles = true } = {}) => {
      talk = { ...talk, ...next };
      fails = false;
      await act(() => queryClient.invalidateQueries({ queryKey: ['scope', 'test', 'talk'] }));
      await pass(settles ? 450 : 0);
    },
    /** The server has said that the person has these parts of the app now, and no others. */
    give: async (sights: Parameters<typeof without>[0]) => {
      access = without(sights);
      await view.rerender(tree());
      await pass(400);
    },
    goTo: async (pathname: string) => {
      mockPathname = pathname;
      await view.rerender(tree());
      await pass(0);
    },
  };
}

const listeners = new Set<(state: AppStateStatus) => void>();
const appState = (state: AppStateStatus) => listeners.forEach((listener) => listener(state));
beforeEach(() => {
  // A little before the first message that comes: its words are "now".
  jest.useFakeTimers({ now: Date.UTC(2026, 11, 16, 8, 5) });
  listeners.clear();
  mockPathname = '/explore';
  mockPush.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.add(listener);
    return { remove: () => void listeners.delete(listener) };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('a banner for a message (D-508)', () => {
  it('shows who wrote and their words, and not what was already waiting', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    expect(banner()).toBeNull();
    await app.hear({ chats: [chat(20, ravi, 5, 'Did you see the second part?')] });
    expect(screen.getByText('Talk · now')).toBeOnTheScreen();
    expect(screen.getByText('Ravi')).toBeOnTheScreen();
    expect(screen.getByText('Did you see the second part?')).toBeOnTheScreen();
  });

  it('does not take everything for news when the first read failed', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] }, { broken: true });
    await app.hear({});
    expect(banner()).toBeNull();
    await app.hear({ chats: [chat(20, ravi, 5)] });
    expect(banner()).not.toBeNull();
  });

  it('opens the chat on a tap, and is gone', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'look')] });
    await fireEvent.press(screen.getByRole('button', { name: 'Ravi: look. Open the chat' }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining(`/conversations/${id(20)}`));
    await pass(400);
    expect(banner()).toBeNull();
  });

  it('opens a thread too', async () => {
    const app = await opened({ threads: [thread(40, 4, 'one')] });
    await app.hear({ threads: [thread(40, 5, 'Just finished Part 2.')] });
    expect(screen.getByText('Moon and tides · now')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Meera in Moon and tides: Just finished Part 2. Open the thread' }),
    );
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining(`/threads/${id(40)}`));
  });

  it('goes after four seconds, and marks nothing read', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await pass(3000);
    expect(banner()).not.toBeNull();
    await pass(1300);
    expect(banner()).toBeNull();
    expect(app.markRead).not.toHaveBeenCalled();
    await app.hear({});
    expect(banner()).toBeNull();
  });

  it('stays while it is touched, and goes on counting from where it was', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await pass(2000);
    await fireEvent(banner()!, 'touchStart', touch(60));
    await pass(9000);
    expect(banner()).not.toBeNull();
    await fireEvent(banner()!, 'touchEnd', touch(60));
    await pass(1000);
    expect(banner()).not.toBeNull();
    await pass(1200);
    expect(banner()).toBeNull();
  });

  it('stays under a mouse and while the keyboard is in it', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    const mouse = { nativeEvent: { pointerType: 'mouse' } };
    for (const [comes, goes] of [
      ['pointerEnter', 'pointerLeave'],
      ['focus', 'blur'],
    ] as const) {
      await fireEvent(banner()!, comes, mouse);
      await pass(5000);
      expect(banner()).not.toBeNull();
      await fireEvent(banner()!, goes, mouse);
    }
    await pass(4300);
    expect(banner()).toBeNull();
  });

  it('stays while the app is behind something else', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await act(() => appState('background'));
    await pass(20_000);
    expect(banner()).not.toBeNull();
    await act(() => appState('active'));
    await pass(4300);
    expect(banner()).toBeNull();
  });

  it('is gone when the app comes back long after it', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await act(() => appState('background'));
    jest.setSystemTime(Date.UTC(2026, 11, 16, 11, 0));
    await act(() => appState('active'));
    await pass(400);
    expect(banner()).toBeNull();
  });

  it('is told to VoiceOver, which has no live regions: once, and again with new words', async () => {
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    told.mockClear();
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'one')] });
    await pass(400);
    await app.hear({ chats: [chat(20, ravi, 6, 'two')] });
    expect(Platform.OS).toBe('ios');
    expect(told.mock.calls).toEqual([['Ravi: one. Open the chat'], ['Ravi: two. Open the chat']]);
  });

  it('is put away by a quick flick on a phone, where the press is heard before the finger is lifted', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await pass(400);
    await fireEvent(banner()!, 'touchStart', touch(60));
    await fireEvent(banner()!, 'touchMove', touch(46));
    await fireEvent.press(screen.getByTestId('banner-open', hidden));
    await fireEvent(banner()!, 'touchEnd', touch(46));
    expect(mockPush).not.toHaveBeenCalled();
    await pass(300);
    expect(banner()).toBeNull();
  });

  it('is put away by its button and by a flick up, and not by a finger that only rests on it', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5)] });
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await pass(300);
    expect(banner()).toBeNull();

    await app.hear({ chats: [chat(20, ravi, 6)] });
    await pass(400);
    await fireEvent(banner()!, 'touchStart', touch(60));
    await fireEvent(banner()!, 'touchMove', touch(56));
    await fireEvent(banner()!, 'touchEnd', touch(56));
    await pass(300);
    expect(banner()).not.toBeNull();
    await fireEvent(banner()!, 'touchStart', touch(60));
    await fireEvent(banner()!, 'touchMove', touch(20));
    await fireEvent(banner()!, 'touchEnd', touch(20));
    // A browser makes a click of every finger that is lifted: this one is no tap.
    await fireEvent.press(screen.getByTestId('banner-open', hidden));
    expect(mockPush).not.toHaveBeenCalled();
    await pass(300);
    expect(banner()).toBeNull();
    expect(app.markRead).not.toHaveBeenCalled();
  });

  it('takes the new words of the same chat in place, and starts its time again', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'one')] });
    await pass(3000);
    await app.hear({ chats: [chat(20, ravi, 6, 'two')] });
    expect(screen.queryByText('one')).toBeNull();
    expect(screen.getByText('two')).toBeOnTheScreen();
    await pass(3000);
    expect(banner()).not.toBeNull();
    await pass(900);
    expect(banner()).toBeNull();
  });

  it('shows one at a time: the next comes a moment after the first has gone', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4), chat(30, meera, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'from Ravi'), chat(30, meera, 6, 'from Meera')] });
    expect(screen.getByText('from Ravi')).toBeOnTheScreen();
    expect(screen.queryByText('from Meera')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await pass(260);
    expect(banner()).toBeNull();
    await pass(200);
    expect(banner()).toBeNull();
    await pass(200);
    expect(screen.getByText('from Meera')).toBeOnTheScreen();
  });

  it('is one banner for several chats over a Scroll, and opens Talk', async () => {
    const Reader = () => {
      useReadingNow(true);
      return null;
    };
    const app = await opened({ chats: [chat(20, ravi, 4), chat(30, meera, 4)] }, { beside: <Reader /> });
    await app.hear({ chats: [chat(20, ravi, 6), chat(30, meera, 5)] });
    expect(screen.getByText('3 new messages')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^3 new messages: .*Open Talk$/ }));
    expect(mockPush).toHaveBeenCalledWith('/conversations');
    await pass(1000);
    expect(banner()).toBeNull();
  });

  it('never comes in the chat it is from or in Talk’s list, and goes when the person opens that chat', async () => {
    mockPathname = `/conversations/${id(20)}`;
    const app = await opened({ chats: [chat(20, ravi, 4), chat(30, meera, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5), chat(30, meera, 4)] });
    expect(banner()).toBeNull();
    await app.hear({ chats: [chat(20, ravi, 5), chat(30, meera, 5)] });
    expect(banner()).not.toBeNull();
    await app.goTo(`/conversations/${id(30)}`);
    await pass(300);
    expect(banner()).toBeNull();
    await app.goTo('/conversations');
    await app.hear({ chats: [chat(20, ravi, 6), chat(30, meera, 6)] });
    expect(banner()).toBeNull();
  });

  it('does not come for a muted chat, or with the switch off', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'psst', { muted: true })] });
    expect(banner()).toBeNull();
    await screen.unmount();
    const off = await opened({ chats: [chat(20, ravi, 4)] }, { preferences: { chatBanners: false } });
    await off.hear({ chats: [chat(20, ravi, 5)] });
    expect(banner()).toBeNull();
  });
});

describe('a banner for a mention or an invitation (D-170, #965)', () => {
  it('says which room, who mentioned the person and the first words, and not what was already waiting', async () => {
    const app = await opened({ notices: [mention(1)] });
    expect(banner()).toBeNull();
    await app.hear({ notices: [mention(2), mention(1)] });
    expect(screen.getByText('Black Hole Hours · now')).toBeOnTheScreen();
    expect(screen.getByText('Omar mentioned you')).toBeOnTheScreen();
    expect(screen.getByText('“@Mira did Part 2 say how big the ring would look?”')).toBeOnTheScreen();
  });

  it('is never about the room the person is in, whose mentions are read by their being there', async () => {
    mockPathname = `/rooms/${roomA}/t/${id(5)}`;
    const app = await opened();
    await app.hear({ notices: [mention(2)] });
    expect(app.markRead).toHaveBeenCalledWith({ version: 'notices.v1', target: { kind: 'room', roomId: roomA } });
    expect(banner()).toBeNull();
  });

  it('opens the room at the message on a tap, and marks that notice read', async () => {
    const app = await opened();
    await app.hear({ notices: [mention(2, { room: { roomId: roomB, name: 'Space room' } })] });
    await fireEvent.press(
      screen.getByRole('button', { name: /^Omar mentioned you: .* Open Space room at the message$/ }),
    );
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${roomB}/t/${id(5)}`);
    expect(app.markRead).toHaveBeenCalledWith(oneRead(102));
    await pass(400);
    expect(banner()).toBeNull();
  });

  it('is read when it is closed and not when it goes by itself, and the next one follows', async () => {
    const app = await opened();
    await app.hear({ notices: [mention(3, { actor: ravi }), mention(2)] });
    expect(screen.getByText('Omar mentioned you')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(app.markRead).toHaveBeenCalledWith(oneRead(102));
    await pass(1100);
    expect(screen.getByText('Ravi mentioned you')).toBeOnTheScreen();
    await pass(4300);
    expect(banner()).toBeNull();
    expect(app.markRead).toHaveBeenCalledTimes(1);
  });

  it('shows an invitation in its own words, and opens Talk, where the card is, not the room', async () => {
    const app = await opened();
    await app.hear({ notices: [invite(4, { room: { roomId: roomB, name: 'Moon Hours' } })] });
    expect(screen.getByText('Matched by KnowScroll')).toBeOnTheScreen();
    expect(screen.getByText('You were matched into Moon Hours')).toBeOnTheScreen();
    expect(screen.queryByText(/mentioned you/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /Open Talk to answer the invitation to Moon Hours$/ }));
    expect(mockPush).toHaveBeenCalledWith('/conversations');
    expect(app.markRead).toHaveBeenCalledWith(oneRead(104));
  });

  it('keeps the two switches of this device apart', async () => {
    const both = { notices: [invite(4), mention(2, { room: { roomId: roomB, name: 'Space room' } })] };
    const invitesOff = await opened({}, { preferences: { inviteBanners: false } });
    await invitesOff.hear(both);
    expect(screen.getByText('Omar mentioned you')).toBeOnTheScreen();
    await screen.unmount();
    const chatsOff = await opened({}, { preferences: { chatBanners: false } });
    await chatsOff.hear(both);
    expect(screen.getByText('Matched by KnowScroll')).toBeOnTheScreen();
  });

  it('does not take the place of a message that is showing', async () => {
    const app = await opened({ chats: [chat(20, ravi, 4)] });
    await app.hear({ chats: [chat(20, ravi, 5, 'from Ravi')] });
    await app.hear({ notices: [mention(2)] });
    expect(screen.getByText('from Ravi')).toBeOnTheScreen();
    expect(screen.queryByText('Omar mentioned you')).toBeNull();
  });
});

it('shows nothing when signed out', async () => {
  mockAccount = { status: 'signed_out', reason: 'none' };
  await render(<BannerHost />);
  expect(screen.queryByTestId('banner-host', hidden)).toBeNull();
});

const touch = (pageY: number) => ({ nativeEvent: { pageX: 100, pageY, touches: [{ pageX: 100, pageY }] } });
const oneRead = (n: number) => ({ version: 'notices.v1', target: { kind: 'notices', noticeIds: [id(n)] } });

describe('a banner of a part of the app that was taken away (#1132)', () => {
  const all = { talk: 'on', threads: 'on', rooms: 'on' } as const;
  it.each<[string, Partial<Record<keyof typeof all, 'hidden'>>, Partial<Talk>, Partial<Talk>]>([
    ['a chat', { talk: 'hidden' }, { chats: [chat(20, ravi, 4)] }, { chats: [chat(20, ravi, 5)] }],
    ['a thread', { threads: 'hidden' }, { threads: [thread(40, 4, 'one')] }, { threads: [thread(40, 5, 'two')] }],
    ['a mention', { rooms: 'hidden' }, {}, { notices: [mention(2)] }],
    ['an invitation', { rooms: 'hidden' }, {}, { notices: [invite(2)] }],
  ])('%s: goes at once, and is not news when the part comes back', async (_, taken, before, after) => {
    const app = await opened(before);
    await app.hear(after);
    expect(banner()).not.toBeNull();
    await app.give({ ...all, ...taken });
    expect(banner()).toBeNull();
    await app.give(all);
    await app.hear({});
    expect(banner()).toBeNull();
  });
});
