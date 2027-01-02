import type * as React from 'react';
import type { ReactElement } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope, AccountScopeState, TalkSearch } from '@knowscroll/client-core';
import { friend, visitServer } from '@knowscroll/client-core/visit-fixture';
import { FEATURE_NAMES, type FeatureName, type TalkSearchHit } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest, type AccountAccess } from '../../providers/account-access';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { AccessibilityScreen } from '../account/accessibility-screen';
import { AccountScreen } from '../account/account-screen';
import { AppearanceScreen } from '../account/appearance-screen';
import { NotificationsScreen } from '../account/notifications-screen';
import { ShareIntoChatSheet } from '../conversations/share-into-chat-sheet';
import { StartFromTalkSheet } from '../conversations/start-from-talk-sheet';
import { StartThreadSheet } from '../conversations/start-thread-sheet';
import type { TalkLists } from '../conversations/talk-list';
import { FirstArrivalScreen } from '../explore/first-arrival-screen';
import { ClearPanel } from '../privacy/clear-panel';
import { PrivacyScreen } from '../privacy/privacy-screen';
import { MatchingFacts } from '../rooms/matching-sheet';
import { PostSheet } from '../rooms/post-sheet';
import { KeyboardMapSheet } from '../shell/keyboard-map';
import { SearchResults } from '../talk-search/search-results';
import { newSearch } from '../talk-search/use-start-search';
import { VisibilityScreen } from '../visibility/visibility-screen';
import { without } from './access.fixture';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    Link: ({ children }: { children: ReactElement }) => children,
    useNavigation: () => ({
      addListener: () => () => undefined,
      getState: () => undefined,
      getParent: () => undefined,
    }),
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('../saved/use-kept', () => ({ useKept: () => ({ status: 'ready', items: [], older: 'none' }) }));
let mockAccount: AccountScopeState;
jest.mock('../../providers/account-scope', () => {
  const state = { deletion: undefined, clear: undefined };
  const privacy = { subscribe: () => () => undefined, getState: () => state, refreshStatus: jest.fn() };
  const answer = () => ({ state: mockAccount, manager: { refresh: jest.fn(), privacy } });
  return { useAccountScope: answer, useAccountScopeIfPresent: answer, useAccountInitial: () => 'D' };
});

/** How a page names a feature, in any of its words. */
const NAMES: Readonly<Record<FeatureName, RegExp>> = {
  reels: /\breels?\b|\bvideos?\b|\bplayback\b/i,
  universe: /\buniverses?\b|\bplanets?\b|\bsystems?\b|\bworlds?\b|\bvisit(?!@)/i,
  talk: /\btalk\b|\bbanners?\b|\bmessages?\b|\btyping\b/i,
  threads: /\ba thread\b(?! in a room)|\bthreads? (and|never)\b|\bthreads\b/i,
  rooms: /\brooms?\b/i,
};
/** What stays: it says what is removed from what is stored already, and who sees that a message was read. */
const STAYS = [
  'Removes your history and universe. Keep and conversations stay.',
  'Removes your account, universe and Keep. Friendships end too.',
  /^Friends see when you’ve read their messages\./,
  'Your universe: every system, planet and region.',
  'Your conversations, threads, rooms and messages.',
];

const PAGES: Readonly<Record<string, ReactElement>> = {
  Account: <AccountScreen />,
  Appearance: <AppearanceScreen />,
  Notifications: <NotificationsScreen />,
  Accessibility: <AccessibilityScreen />,
  Privacy: <PrivacyScreen />,
  'Clear exploration': <ClearPanel />,
  'what friends see': <VisibilityScreen />,
  'the keys': <KeyboardMapSheet visible onClose={jest.fn()} />,
};

const NO_CHATS = {
  state: 'ready',
  failed: false,
  people: [],
  threads: [],
  rooms: [],
  older: { items: [], hasMore: false, loadingMore: false, failed: false },
} as unknown as TalkLists;
const searchOfTalk = (scope: AccountScope) => (
  <SearchResults lists={NO_CHATS} search={newSearch(scope, undefined)} level={1} />
);

/** The answer to a search over these lists, with the messages it found. */
const searched =
  (lists: TalkLists, typed: string, hits: readonly TalkSearchHit[] = [], hasMore = false) =>
  () => {
    const state = { typed, words: typed, phase: 'ready', hits, hasMore, loadingMore: false, moreFailed: false };
    const search = { within: undefined, subscribe: () => () => undefined, getState: () => state };
    return <SearchResults lists={lists} search={search as unknown as TalkSearch} level={1} />;
  };
const FOUND_IN_A_THREAD = {
  place: {
    kind: 'thread',
    thread: { threadId: '0199a000-0000-7000-8000-000000000031' },
    root: { metadata: { title: 'Two threads of a rope' } },
  },
  messageId: '0199a000-0000-7000-8000-000000000032',
  sequence: 1,
  author: friend,
  mine: false,
  recordedAt: '2026-12-01T00:00:00.000Z',
  excerpt: 'All threads hold',
} as unknown as TalkSearchHit;
const findsNothing = searched(NO_CHATS, 'tides');
const WITH_A_CHAT = {
  ...NO_CHATS,
  people: [
    {
      conversation: { conversationId: 'c1', membershipId: 'm1', membershipRevision: 1 },
      peer: friend,
      latestMessageSequence: 0,
      own: { readThroughSequence: 0, muted: false },
    },
  ],
} as unknown as TalkLists;
const findsAChat = searched(WITH_A_CHAT, friend.displayName);

/** Every sentence of the page, and what a screen reader is told. */
function said(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(said);
  if (node === null || typeof node !== 'object') return [];
  const { props, children } = node as { props: Record<string, unknown>; children: unknown };
  const label = props['accessibilityLabel'] ?? props['aria-label'];
  const inside = Array.isArray(children) ? (children as unknown[]) : [];
  const text = inside.every((child) => typeof child === 'string') ? [inside.join('')] : inside.flatMap(said);
  return typeof label === 'string' ? [label, ...text] : text;
}

/** One policy for all pages: recording is on or paused, as the person chose. */
const recording = (on: boolean) => {
  const state = { status: 'current', policy: { on, generation: 1 }, revision: 1 };
  return { subscribe: () => () => undefined, getState: () => state, refresh: () => Promise.resolve() };
};

async function sentences(
  page: ReactElement | ((scope: AccountScope) => ReactElement),
  access: AccountAccess,
  recordingOn = true,
): Promise<string[]> {
  const server = visitServer();
  const scope = Object.create(server.scope, { recording: { value: recording(recordingOn) } }) as AccountScope;
  mockAccount = { status: 'signed_in', scope };
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <DevicePreferencesProvider>
          <AccountAccessForTest value={access}>{typeof page === 'function' ? page(scope) : page}</AccountAccessForTest>
        </DevicePreferencesProvider>
      </DisplayProvider>
    </QueryClientProvider>,
  );
  await act(() => Promise.resolve());
  await waitFor(() => expect(screen.queryByLabelText(/^Loading your sharing/)).toBeNull());
  const all = said(screen.toJSON());
  await screen.unmount();
  server.scope.end();
  return all;
}

// What needs a feature goes with it, as the server decides it.
const HIDDEN: readonly (readonly [string, readonly FeatureName[]])[] = [
  ['reels', ['reels']],
  ['universe', ['universe']],
  ['talk', ['talk', 'threads', 'rooms']],
  ['threads', ['threads']],
  ['rooms', ['rooms']],
  ['everything', FEATURE_NAMES],
];
const stays = (line: string) => STAYS.some((own) => (typeof own === 'string' ? own === line : own.test(line)));

describe('a hidden feature leaves no trace', () => {
  describe.each(HIDDEN)('%s', (_, gone) => {
    const access = without(Object.fromEntries(gone.map((name) => [name, 'hidden'])));
    it.each(Object.entries(PAGES))('on the page %s', async (__, page) => {
      const lines = [...(await sentences(page, access)), ...(await sentences(page, access, false))];
      expect(lines.filter((line) => gone.some((name) => NAMES[name].test(line)) && !stays(line))).toEqual([]);
    });
  });

  // A page of a part that is there can name one that is not, and the first page of Explore stands at a start without the server too.
  it.each<[FeatureName, string, (scope: AccountScope) => ReactElement]>([
    ['reels', 'the first page of Explore', () => <FirstArrivalScreen />],
    [
      'reels',
      'sharing into a chat',
      (scope) => <ShareIntoChatSheet visible scope={scope} name="Ravi" onShare={jest.fn()} onClose={jest.fn()} />,
    ],
    [
      'reels',
      'starting a thread from Talk',
      (scope) => <StartFromTalkSheet visible scope={scope} onClose={jest.fn()} />,
    ],
    [
      'reels',
      'starting a thread in a chat',
      (scope) => (
        <StartThreadSheet visible scope={scope} roots={[]} peer={friend} onShareFirst={jest.fn()} onClose={jest.fn()} />
      ),
    ],
    [
      'reels',
      'posting in a room',
      (scope) => (
        <PostSheet
          visible
          scope={scope}
          roomId={friend.personId}
          working={false}
          postsPerDay={3}
          onPost={jest.fn()}
          onOpenExisting={jest.fn()}
          onClose={jest.fn()}
        />
      ),
    ],
    ['universe', 'what matching is', () => <MatchingFacts />],
    ['threads', 'the search of Talk', searchOfTalk],
    ['rooms', 'the search of Talk', searchOfTalk],
    ['rooms', 'a search of Talk that finds nothing', findsNothing],
    ['threads', 'a search of Talk that finds a chat', findsAChat],
    ['rooms', 'a search of Talk that finds a chat', findsAChat],
    ['threads', 'a search of Talk that found a message in a thread', searched(NO_CHATS, 'hold', [FOUND_IN_A_THREAD])],
  ])('%s: %s', async (feature, _, page) => {
    const named = async (access: AccountAccess) =>
      (await sentences(page, access)).filter((line) => NAMES[feature].test(line));
    expect(await named(without({}))).not.toEqual([]);
    expect(await named(without({ [feature]: 'hidden' }))).toEqual([]);
  });

  it('does not say that a search found no message while there are more to look at', async () => {
    const lines = await sentences(
      searched(NO_CHATS, 'hold', [FOUND_IN_A_THREAD], true),
      without({ threads: 'hidden' }),
    );
    expect(lines).toContain('Show more messages');
    expect(lines.filter((line) => /^(No messages|Nothing)/.test(line))).toEqual([]);
  });

  it('is measured against pages that do name each feature to somebody who has it', async () => {
    const everything: string[] = [];
    for (const page of Object.values(PAGES)) everything.push(...(await sentences(page, without({}))));
    for (const feature of FEATURE_NAMES) expect(everything.some((line) => NAMES[feature].test(line))).toBe(true);
  });
});
