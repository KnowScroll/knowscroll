import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import type { TalkThemeName } from '@knowscroll/design-tokens';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { id, member, workspaceValue } from './room-fixtures';
import { RoomDiscussionScreen } from './room-discussion-screen';
import { RoomWorkspaceContext } from './room-workspace-context';

jest.mock('expo-status-bar', () => ({ setStatusBarStyle: jest.fn() }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockAccount = { current: { status: 'signed_in', scope: {} } as { status: string; scope?: object } };
jest.mock('../../providers/account-scope', () => ({
  useAccountScope: () => ({ state: mockAccount.current, manager: { refresh: jest.fn() } }),
}));
// The channel and the thread are drawn elsewhere; here they only say which of the two the address opened.
jest.mock('./member-room', () => ({
  MemberRoom: ({ channel }: { channel: { kind: string; discussionId?: string } }) => {
    const { Text } = jest.requireActual<typeof ReactNative>('react-native');
    return <Text testID="channel">{`${channel.kind}:${channel.discussionId ?? ''}`}</Text>;
  },
}));
jest.mock('./discussion-screen', () => ({
  OpenDiscussion: ({ discussionId }: { discussionId: string }) => {
    const { Text } = jest.requireActual<typeof ReactNative>('react-native');
    return <Text testID="thread">{discussionId}</Text>;
  },
}));

const topic = (n: number, pinned: boolean) => ({
  discussionId: id(n),
  kind: 'topic' as const,
  title: `Topic ${String(n)}`,
  pinned,
  lastActivityAt: '2026-10-24T08:00:00.000Z',
  replyCount: 0,
});
const open = (discussionId: string, patch: Parameters<typeof workspaceValue>[0] = {}, look: TalkThemeName = 'sky') =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <TalkThemeProvider name={look}>
        <RoomWorkspaceContext.Provider
          value={workspaceValue({ view: member({ discussions: [topic(10, true), topic(11, false)] }), ...patch })}
        >
          <RoomDiscussionScreen roomId={id(1)} discussionId={discussionId} />
        </RoomWorkspaceContext.Provider>
      </TalkThemeProvider>
    </DisplayProvider>,
  );

beforeEach(() => {
  jest.mocked(setStatusBarStyle).mockClear();
  mockAccount.current = { status: 'signed_in', scope: {} };
});

describe('an old address for one discussion (/rooms/<id>/t/<discussionId>)', () => {
  it('opens a topic the maker pinned as a channel under the room’s header', async () => {
    await open(id(10));
    expect(screen.getByTestId('channel')).toHaveTextContent(`discussion:${id(10)}`);
    expect(screen.queryByTestId('thread')).toBeNull();
  });

  it('opens any other discussion as a thread, a page of its own', async () => {
    await open(id(11));
    expect(screen.getByTestId('thread')).toHaveTextContent(id(11));
    expect(screen.queryByTestId('channel')).toBeNull();
  });

  it('opens a discussion the room does not list (a Feed post, a Scroll thread) as a thread', async () => {
    await open(id(40));
    expect(screen.getByTestId('thread')).toHaveTextContent(id(40));
  });

  it.each([
    ['sky', 'light'],
    ['daylight', 'dark'],
  ] as const)('sets the phone’s clock by Talk’s ground over a thread (%s)', async (look, icons) => {
    await open(id(11), {}, look);
    expect(setStatusBarStyle).toHaveBeenLastCalledWith(icons);
  });

  it('leaves the clock to the room’s band over a channel', async () => {
    await open(id(10));
    expect(setStatusBarStyle).not.toHaveBeenCalled();
  });

  it('waits for the room before it decides between a channel and a thread, so one is never drawn as the other', async () => {
    await open(id(10), { state: { phase: 'loading', view: undefined } });
    expect(screen.getByLabelText('Loading discussion')).toBeOnTheScreen();
    expect(screen.queryByTestId('thread')).toBeNull();
    expect(screen.queryByTestId('channel')).toBeNull();
  });

  it('never asks for an address that is not a discussion, and asks a signed-out person to sign in', async () => {
    await open('nonsense');
    expect(screen.getByText('Check the address and try again.')).toBeOnTheScreen();
    mockAccount.current = { status: 'signed_out' };
    await open(id(10));
    expect(screen.getByText('Sign in to read this discussion')).toBeOnTheScreen();
  });
});
