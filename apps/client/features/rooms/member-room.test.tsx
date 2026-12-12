import { useState, type ReactNode } from 'react';
import type * as React from 'react';
import type * as ReactNative from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { MemberRoom } from './member-room';
import {
  channelsReady,
  channelsState,
  engineMember,
  engineRoom,
  face,
  id,
  member,
  person,
  privateMember,
  privateMembers,
  workspaceValue,
} from './room-fixtures';
import { RoomWorkspaceContext } from './room-workspace-context';

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: mockReplace, canGoBack: () => false }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// The discussion itself is read elsewhere; a channel here is only the place the room puts it, with the "+" it was given.
jest.mock('./discussion-screen', () => ({
  OpenDiscussion: ({
    discussionId,
    channelName,
    onPlus,
  }: {
    discussionId: string;
    channelName?: string;
    onPlus?: () => void;
  }) => {
    const { Text, Pressable } = jest.requireActual<typeof ReactNative>('react-native');
    return (
      <>
        <Text testID="channel-discussion">{discussionId}</Text>
        <Text testID="channel-name">{channelName}</Text>
        {onPlus === undefined ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="Share, new thread" onPress={onPlus} />
        )}
      </>
    );
  },
}));
jest.mock('./feed-screen', () => ({
  RoomFeedPanel: () => {
    const { Text } = jest.requireActual<typeof ReactNative>('react-native');
    return <Text testID="feed-panel">the feed</Text>;
  },
}));
// The stage itself is drawn in watch.test.tsx; the room only needs to know whether a session is on, and to open the sheet.
const mockWatch: { current: { controller: object; state: object } } = {
  current: {
    controller: {
      load: jest.fn(),
      loadReels: jest.fn(),
      start: jest.fn(),
      join: jest.fn(),
      leave: jest.fn(),
      stop: jest.fn(),
    },
    state: {
      phase: 'ready',
      view: undefined,
      receivedAt: 0,
      reels: undefined,
      reelsFailed: false,
      offline: false,
      working: false,
      refused: false,
      recordingPaused: false,
      notSaved: undefined,
    },
  },
};
jest.mock('./use-watch', () => ({ useRoomWatch: () => mockWatch.current }));
jest.mock('./watch-stage', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return { WatchStage: () => <Text testID="watch-stage">on stage</Text> };
});
jest.mock('./use-room', () => ({
  ...jest.requireActual<object>('./use-room'),
  useRoomSky: () => ({ controller: {}, state: { phase: 'loading', view: undefined, working: false } }),
  useRoomTopics: () => [],
}));

const scope = {} as unknown as AccountScope;
const onBack = jest.fn();
/** The room's layout keeps the Watch sheet's state; here the test does, so a press on the list's Watch row opens it for real. */
function Layout({ ws, children }: { readonly ws: ReturnType<typeof workspaceValue>; readonly children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <RoomWorkspaceContext.Provider value={{ ...ws, watchSheet: { open, setOpen } }}>
      {children}
    </RoomWorkspaceContext.Provider>
  );
}
const tree = (
  ws: ReturnType<typeof workspaceValue>,
  channel: React.ComponentProps<typeof MemberRoom>['channel'] = { kind: 'general' },
) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <Layout ws={ws}>
      <MemberRoom scope={scope} view={ws.state.view as ReturnType<typeof member>} channel={channel} onBack={onBack} />
    </Layout>
  </DisplayProvider>
);
const room = (
  ws: ReturnType<typeof workspaceValue>,
  channel: React.ComponentProps<typeof MemberRoom>['channel'] = { kind: 'general' },
) => render(tree(ws, channel));

beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  onBack.mockClear();
});

describe('opening a room', () => {
  it('lands in # general: the header says so and the discussion is General’s', async () => {
    await room(workspaceValue());
    expect(screen.getByTestId('channel-discussion')).toHaveTextContent(id(5));
    expect(screen.getByTestId('channel-name')).toHaveTextContent('# general');
    expect(screen.getByRole('button', { name: 'Channels and threads in this room' })).toHaveTextContent(/general/);
    // The old tabs are gone.
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('goes back to Talk from the header', async () => {
    await room(workspaceValue());
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Talk' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('puts the number of people here in the title only from three, and never says "online"', async () => {
    await room(workspaceValue());
    expect(screen.getByTestId('channel-subline')).toHaveTextContent(/^Space room$/);
    await room(
      workspaceValue({
        view: member({ here: { faces: [face(10, 'Ravi', true), face(11, 'Asha'), face(12, 'Kenji')], count: 3 } }),
      }),
    );
    expect(screen.getByTestId('channel-subline')).toHaveTextContent('Space room · 3 here');
    expect(screen.queryByText(/online/i)).toBeNull();
  });

  it('names who is here and who lives here on the faces, which open the people', async () => {
    await room(workspaceValue({ view: member({ here: { faces: [face(10, 'Ravi', true), face(11, 'Asha')] } }) }));
    const faces = screen.getByRole('button', { name: 'Who is here: Asha. Residents: Nova, Halley' });
    await fireEvent.press(faces);
    expect(screen.getByRole('header', { name: 'Here now · 2' })).toBeOnTheScreen();
    expect(screen.getByText('Ravi (you)')).toBeOnTheScreen();
    expect(screen.getByText('here last night')).toBeOnTheScreen();
  });

  it('opens the Feed as a channel and moves its mark on its newest post, so its dot goes', async () => {
    const ws = workspaceValue();
    await room(ws, { kind: 'feed' });
    expect(screen.getByTestId('feed-panel')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Channels and threads in this room' })).toHaveTextContent(/Feed/);
    expect(ws.channelsController.markRead).toHaveBeenCalledWith(id(20), Number.MAX_SAFE_INTEGER);
  });

  it('opens a channel a moderator pinned as the discussion, named with its #', async () => {
    const pinned = {
      discussionId: id(21),
      kind: 'topic' as const,
      title: 'telescopes',
      pinned: true,
      lastActivityAt: '2026-10-24T08:00:00.000Z',
      replyCount: 4,
    };
    await room(workspaceValue({ view: member({ discussions: [pinned] }) }), {
      kind: 'discussion',
      discussionId: id(21),
    });
    expect(screen.getByTestId('channel-discussion')).toHaveTextContent(id(21));
    expect(screen.getByTestId('channel-name')).toHaveTextContent('# telescopes');
    expect(screen.getByRole('button', { name: 'Channels and threads in this room' })).toHaveTextContent(/telescopes/);
  });
});

describe('the title opens the list', () => {
  const open = async (ws = workspaceValue()) => {
    await room(ws);
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
  };

  it('shows the room’s list as a navigation landmark and opens a channel in place of this one', async () => {
    await open();
    const nav = screen.getByLabelText('Space room: channels and threads');
    await fireEvent.press(within(nav).getByTestId(`channel-row-${id(20)}`));
    expect(mockReplace).toHaveBeenCalledWith(`/rooms/${id(1)}/feed`);
    expect(screen.queryByLabelText('Space room: channels and threads')).toBeNull();
  });

  it('opens a thread over the channel, so Back is the channel', async () => {
    await open();
    await fireEvent.press(screen.getByTestId(`channel-row-${id(30)}`));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${id(30)}`);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('only closes the list when the channel chosen is the one the person is in', async () => {
    await open();
    await fireEvent.press(screen.getByTestId(`channel-row-${id(5)}`));
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Space room: channels and threads')).toBeNull();
  });

  it('opens all the threads from "All N"', async () => {
    await open();
    await fireEvent.press(screen.getByRole('link', { name: 'All 9 threads' }));
    expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/threads`);
  });

  it('opens the room menu from the list’s band, after the list has closed', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Room menu' }));
    expect(screen.queryByLabelText('Space room: channels and threads')).toBeNull();
    expect(screen.getByTestId('room-menu')).toBeOnTheScreen();
  });

  it('shows only # general and who lives here in a Day 1 room', async () => {
    await open(
      workspaceValue({
        channels: channelsState({
          view: channelsReady({ channels: [channelsReady().channels[0]!], threads: { rows: [], total: 0 } }),
        }),
      }),
    );
    expect(screen.getAllByTestId(/^channel-row-/)).toHaveLength(1);
    expect(screen.getByTestId('channel-list-residents')).toHaveTextContent('Nova and Halley live here');
  });
});

describe('the "+" in the message box', () => {
  it('offers Share a Reel or Scroll and New thread, and nothing else', async () => {
    await room(workspaceValue());
    await fireEvent.press(screen.getByRole('button', { name: 'Share, new thread' }));
    expect(screen.getByText('Share a Reel or Scroll')).toBeOnTheScreen();
    expect(screen.getByText('New thread')).toBeOnTheScreen();
    for (const gone of [/Activities/, /What if/, /Continue/, /Make it a Reel/])
      expect(screen.queryByText(gone)).toBeNull();
  });

  it('starts a thread of its own and opens it', async () => {
    const startDiscussion = jest.fn(() => Promise.resolve(id(70)));
    await room(workspaceValue({ controller: { startDiscussion } }));
    await fireEvent.press(screen.getByRole('button', { name: 'Share, new thread' }));
    await fireEvent.press(screen.getByTestId('plus-thread'));
    await fireEvent.changeText(screen.getByTestId('start-topic-title'), 'Why do stars twinkle?');
    await fireEvent.press(screen.getByTestId('start-topic-submit'));
    await waitFor(() =>
      expect(startDiscussion).toHaveBeenCalledWith({ kind: 'topic', title: 'Why do stars twinkle?' }),
    );
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${id(70)}`));
  });

  it('is not offered where the person cannot post', async () => {
    await room(workspaceValue({ view: member({ canPost: false }) }));
    expect(screen.queryByRole('button', { name: 'Share, new thread' })).toBeNull();
  });
});

describe('General and the AI notice', () => {
  it('shows the AI notice until it has been read, once', async () => {
    const setPreferences = jest.fn();
    await room(
      workspaceValue({
        view: member({ you: { aiLevel: 'lively', notify: 'mentions', keepOut: false } }),
        controller: { setPreferences },
      }),
    );
    expect(screen.getByTestId('ai-notice')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('ai-notice-ack'));
    expect(setPreferences).toHaveBeenCalledWith({ noticeSeen: true });
  });

  it('shows no notice once it has been read: from then on it is only in the room menu', async () => {
    await room(workspaceValue());
    expect(screen.queryByTestId('ai-notice')).toBeNull();
    expect(screen.getByTestId('channel-discussion')).toBeOnTheScreen();
  });

  it('shows the AI notice in General only, not in another channel', async () => {
    await room(workspaceValue({ view: member({ you: { aiLevel: 'lively', notify: 'mentions', keepOut: false } }) }), {
      kind: 'feed',
    });
    expect(screen.queryByTestId('ai-notice')).toBeNull();
  });
});

describe('the quiet room', () => {
  const quiet = (patch: Partial<ReturnType<typeof member>> = {}) =>
    workspaceValue({
      view: member({ lastMessageAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), ...patch }),
    });

  it('says so, and when a person last wrote, with a way to leave a question; no replay, no warm-up', async () => {
    await room(quiet());
    expect(screen.getByTestId('quiet-pill')).toHaveTextContent('Quiet right now · last person wrote 3 h ago');
    expect(screen.getByTestId('quiet-questions')).toHaveTextContent(/Leave a question/);
    expect(screen.queryByTestId('quiet-offer')).toBeNull();
    expect(screen.queryByTestId('now-replay')).toBeNull();
  });

  it('says the residents are resting for the day, in one line under the header, only when the room says so', async () => {
    await room(workspaceValue());
    expect(screen.queryByTestId('residents-resting')).toBeNull();
    await room(workspaceValue({ view: member({ residentsResting: true }) }));
    expect(screen.getByTestId('residents-resting')).toHaveTextContent('Residents are resting today');
  });

  it('says a room nobody has written in is quiet, and invents no time', async () => {
    await room(quiet({ lastMessageAt: undefined }));
    expect(screen.getByTestId('quiet-pill')).toHaveTextContent('Quiet right now · no one has written yet');
  });

  it('says nothing while the room is talking, and has no question button unless some wait', async () => {
    await room(workspaceValue());
    expect(screen.queryByTestId('quiet-line')).toBeNull();
    await room(workspaceValue({ view: member({ questions: { waiting: 3, replies: [] } }) }));
    expect(screen.getByTestId('quiet-questions')).toHaveTextContent(/3 questions waiting/);
  });

  it('offers no way to leave a question where the person cannot post', async () => {
    await room(quiet({ canPost: false }));
    expect(screen.queryByTestId('quiet-questions')).toBeNull();
  });

  it('opens the questions shelf from the line', async () => {
    await room(quiet({ questions: { waiting: 3, replies: [] } }));
    await fireEvent.press(screen.getByTestId('quiet-questions'));
    expect(screen.getByTestId('questions-sheet')).toBeOnTheScreen();
  });

  it('tells the person who left a question that a person answered it, and takes the notice away when they say so', async () => {
    const setQuestionNotice = jest.fn(() => Promise.resolve(true));
    const reply = {
      discussionId: id(60),
      title: 'How do astronomers know how far away a star is?',
      by: person(61, 'Lena'),
      askedAt: '2026-10-26T21:14:00.000Z',
      at: '2026-10-28T21:20:00.000Z',
    };
    await room(
      workspaceValue({
        view: member({ questions: { waiting: 0, replies: [reply] } }),
        controller: { setQuestionNotice },
      }),
    );
    expect(screen.getByTestId('question-reply-line')).toHaveTextContent(/Lena answered your question · 2 days later/);
    await fireEvent.press(screen.getByTestId('question-reply-dismiss'));
    expect(setQuestionNotice).toHaveBeenCalledWith(id(60), { noticed: true });
  });

  it('opens the answer from the notice, after saying it was seen', async () => {
    const setQuestionNotice = jest.fn(() => Promise.resolve(true));
    const reply = {
      discussionId: id(62),
      title: 'Why is the night sky dark?',
      by: person(61, 'Lena'),
      askedAt: '2026-10-26T21:14:00.000Z',
      at: '2026-10-26T21:20:00.000Z',
    };
    await room(
      workspaceValue({
        view: member({ questions: { waiting: 0, replies: [reply] } }),
        controller: { setQuestionNotice },
      }),
    );
    await fireEvent.press(screen.getByTestId('question-reply-read'));
    expect(setQuestionNotice).toHaveBeenCalledWith(id(62), { noticed: true });
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/rooms/${id(1)}/t/${id(62)}`));
  });
});

describe('Watch together in the room', () => {
  const reel = { assetId: id(80), assetRevision: 1, title: 'How big is the universe?', durationMs: 70_000 };
  const session = {
    phase: 'playing' as const,
    sessionId: id(81),
    reel,
    youIn: false,
    canStop: false,
    elapsedMs: 5_000,
  };
  const serve = (view: object | undefined, actions: object = {}) => {
    mockWatch.current = {
      controller: { load: jest.fn(), loadReels: jest.fn(), start: jest.fn(), ...actions },
      state: {
        phase: 'ready',
        view: view === undefined ? undefined : { status: 'ready', readId: id(9), ...view },
        receivedAt: 0,
        reels: undefined,
        reelsFailed: false,
        offline: false,
        working: false,
        refused: false,
        recordingPaused: false,
        notSaved: undefined,
      },
    };
  };

  it('puts the stage above General while a Reel is on, and the Watch row first in the list with its Live tag', async () => {
    serve({ session });
    const watch = { sessionId: id(81), title: reel.title, live: true as const };
    await room(
      workspaceValue({
        view: member({ watch: { state: 'live' } }),
        channels: channelsState({ view: channelsReady({ watch }) }),
      }),
    );
    expect(screen.getByTestId('watch-stage')).toBeOnTheScreen();
    expect(screen.getByTestId('channel-discussion')).toHaveTextContent(id(5));
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
    expect(screen.getAllByRole('link')[0]).toBe(screen.getByTestId('channel-watch'));
    expect(within(screen.getByTestId('channel-watch')).getByText('Live')).toBeOnTheScreen();
  });

  it('shows no stage while nothing is on, and nothing in the list for a room whose topic has no Reel', async () => {
    serve(undefined);
    await room(workspaceValue());
    expect(screen.queryByTestId('watch-stage')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
    expect(screen.queryByTestId('channel-watch')).toBeNull();
  });

  it('says "Nothing on stage right now" from the list’s row, reads the Reels when asked, and starts one from there', async () => {
    const actions = { start: jest.fn(() => Promise.resolve(true)), loadReels: jest.fn(), load: jest.fn() };
    serve(
      { start: { allowed: true }, last: { kind: 'reel', at: '2026-10-25T21:30:00.000Z', title: 'Tilt, not distance' } },
      actions,
    );
    mockWatch.current.state = { ...mockWatch.current.state, reels: [reel] };
    await room(workspaceValue({ view: member({ watch: { state: 'ready' } }) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
    await fireEvent.press(screen.getByTestId('channel-watch'));
    expect(actions.load).toHaveBeenCalled();
    expect(screen.getByText('Nothing on stage right now')).toBeOnTheScreen();
    expect(screen.getByTestId('watch-last')).toHaveTextContent(/^Last on stage: the Reel “Tilt, not distance”, /);
    await fireEvent.press(screen.getByTestId('watch-choose'));
    expect(actions.loadReels).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(`watch-reel-${reel.assetId}`));
    expect(actions.start).toHaveBeenCalledWith(reel.assetId);
  });

  it('closes the Watch sheet when a Reel starts under it, without updating the layout while rendering, and does not bring it back', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const actions = { load: jest.fn(), loadReels: jest.fn(), start: jest.fn() };
      serve({ start: { allowed: true } }, actions);
      const ws = workspaceValue({ view: member({ watch: { state: 'ready' } }) });
      const screenOf = await room(ws);
      await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
      await fireEvent.press(screen.getByTestId('channel-watch'));
      expect(screen.getByText('Nothing on stage right now')).toBeOnTheScreen();
      // Someone starts a Reel: it is on the stage and the sheet has nothing left to say.
      serve({ session }, actions);
      await screenOf.rerender(tree(ws));
      expect(screen.getByTestId('watch-stage')).toBeOnTheScreen();
      expect(screen.queryByText('Nothing on stage right now')).toBeNull();
      // The Reel ends: the sheet that was closed for it stays closed.
      serve({ start: { allowed: true } }, actions);
      await screenOf.rerender(tree(ws));
      expect(screen.queryByTestId('watch-stage')).toBeNull();
      expect(screen.queryByText('Nothing on stage right now')).toBeNull();
      const warned = errors.mock.calls.filter((call) => String(call[0]).includes('Cannot update a component'));
      expect(warned).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it('takes the person to General from the Watch row in another channel', async () => {
    serve(undefined);
    const watch = { sessionId: id(81), title: reel.title, live: true as const };
    await room(workspaceValue({ channels: channelsState({ view: channelsReady({ watch }) }) }), { kind: 'feed' });
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
    await fireEvent.press(screen.getByTestId('channel-watch'));
    expect(mockReplace).toHaveBeenCalledWith(`/rooms/${id(1)}`);
  });
});

describe('the room on a desktop', () => {
  it('draws only the channel under its own head: the list and the people are the panes beside it', async () => {
    await room(workspaceValue({ panes: true }));
    expect(screen.getByTestId('channel-head')).toHaveTextContent('general');
    expect(screen.queryByRole('button', { name: 'Back to Talk' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Channels and threads in this room' })).toBeNull();
    expect(screen.queryByTestId('people-open')).toBeNull();
    // The room menu is from the head.
    await fireEvent.press(screen.getByRole('button', { name: 'Room menu' }));
    expect(screen.getByTestId('room-menu')).toBeOnTheScreen();
  });
});

describe('a private room (V6_P10)', () => {
  const privateRoom = (as: 'maker' | 'member' = 'member', patch: Partial<ReturnType<typeof member>> = {}) =>
    room(workspaceValue({ view: privateMember(as, patch), members: privateMembers(as) }));

  it('lands in # general and says who made the room and that it is invite only, above the messages', async () => {
    await privateRoom();
    expect(screen.getByTestId('channel-name')).toHaveTextContent('# general');
    expect(screen.getByTestId('private-first-line')).toHaveTextContent('Mira made this room · invite only');
  });

  it('says that of no other kind of room', async () => {
    await room(workspaceValue());
    expect(screen.queryByTestId('private-first-line')).toBeNull();
  });

  it('shows no AI notice, even for a member who has not read one, and no question prompt in a quiet room', async () => {
    const { noticeSeenAt: _unread, ...you } = privateMember('member').you;
    await privateRoom('member', { you, lastMessageAt: undefined });
    expect(screen.queryByTestId('ai-notice')).toBeNull();
    expect(screen.queryByTestId('quiet-line')).toBeNull();
  });

  it('says nothing of resting in a room that has no residents', async () => {
    await privateRoom('member', { residentsResting: true });
    expect(screen.queryByTestId('residents-resting')).toBeNull();
  });

  it('opens the people with no residents in them', async () => {
    await privateRoom('member', { here: { faces: [face(10, 'Ravi', true), face(30, 'Mira')] } });
    await fireEvent.press(screen.getByRole('button', { name: 'Who is here: Mira' }));
    expect(screen.getByRole('header', { name: 'Here now · 2' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Living here' })).toBeNull();
    expect(screen.queryByText(/resident/)).toBeNull();
  });

  it('opens the room menu from the list, and it is the private room’s own', async () => {
    await privateRoom('maker');
    await fireEvent.press(screen.getByRole('button', { name: 'Channels and threads in this room' }));
    await fireEvent.press(screen.getByTestId('room-menu-open'));
    expect(screen.getByTestId('menu-name-look')).toBeOnTheScreen();
    expect(screen.queryByTestId('menu-ai')).toBeNull();
  });
});

describe('an engine room (V6_P03)', () => {
  it('says how many readers it was made for, above the messages, every time', async () => {
    await room(workspaceValue({ view: engineMember() }));
    expect(screen.getByTestId('engine-first-line')).toHaveTextContent('Room opened · made for 5 readers');
    expect(screen.getByTestId('channel-name')).toHaveTextContent('# general');
  });

  it('says nothing of it in a room the matchmaker did not make, or one that does not say', async () => {
    await room(workspaceValue());
    expect(screen.queryByTestId('engine-first-line')).toBeNull();
    await screen.unmount();
    const { madeFor: _unsaid, ...older } = engineMember();
    await room(workspaceValue({ view: older }));
    expect(screen.queryByTestId('engine-first-line')).toBeNull();
  });

  it('says a resting room is resting and that writing wakes it, and keeps the composer', async () => {
    await room(workspaceValue({ view: engineMember({ room: { ...engineRoom, status: 'resting' } }) }));
    expect(screen.getByTestId('resting-line')).toHaveTextContent('This room is resting. Write to wake it.');
    // The composer is the discussion's own: it stays, with the "+" a member who may write has.
    expect(screen.getByRole('button', { name: 'Share, new thread' })).toBeOnTheScreen();
    // A resting room has nothing to say of an unanswered quiet, and no question prompt.
    expect(screen.queryByTestId('quiet-line')).toBeNull();
  });

  it('says nothing of resting in a room that is open', async () => {
    await room(workspaceValue({ view: engineMember() }));
    expect(screen.queryByTestId('resting-line')).toBeNull();
  });
});
