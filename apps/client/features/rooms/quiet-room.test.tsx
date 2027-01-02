import type * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope, RoomController } from '@knowscroll/client-core';
import type { RoomDiscussionSummary } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { QuestionReplyCard } from './quiet-cards';
import { QuestionsSheet } from './questions-sheet';
import { id, member, person, roomState, type Member } from './room-fixtures';
import { TopicCard } from './topic-card';

jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockTopics: { current: readonly object[] | undefined } = { current: [] };
jest.mock('./use-room', () => ({
  useRoomSky: () => ({ controller: {}, state: { phase: 'loading', view: undefined, working: false } }),
  useRoomTopics: () => mockTopics.current,
}));

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

beforeEach(() => {
  mockTopics.current = [];
});

// --- the cards and the shelf (the quiet line itself is tested with the room, in member-room.test.tsx) -------

describe('what the quiet room says on its own', () => {
  it('tells the asker who answered and how long it took, and lets them read it or put it away', async () => {
    const onRead = jest.fn();
    const onDismiss = jest.fn();
    await wrap(
      <QuestionReplyCard
        reply={{
          discussionId: id(3),
          title: 'How do astronomers know how far away a star is?',
          by: person(20, 'Lena'),
          askedAt: '2026-10-26T21:14:00.000Z',
          at: '2026-10-28T19:02:00.000Z',
        }}
        busy={false}
        onRead={onRead}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByTestId('question-reply-line')).toHaveTextContent(/Lena answered your question · 1 day later/);
    expect(screen.getByText('How do astronomers know how far away a star is?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('question-reply-read'));
    await fireEvent.press(screen.getByTestId('question-reply-dismiss'));
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('a question card in General', () => {
  const summary = (patch: Partial<RoomDiscussionSummary> = {}): RoomDiscussionSummary => ({
    discussionId: id(3),
    kind: 'topic',
    title: 'How far away is a star?',
    tag: 'question',
    pinned: false,
    lastActivityAt: '2026-10-26T21:14:00.000Z',
    replyCount: 1,
    ...patch,
  });

  it('says a question is open for people while no person has answered, even when a resident did', async () => {
    await wrap(
      <TopicCard
        topic={{ discussionId: id(3), title: 'How far away is a star?', tag: 'question' }}
        figures={summary({ waiting: true, lastReplyBy: { name: 'Nova', ai: true } })}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.getByText('Open for people')).toBeOnTheScreen();
    expect(screen.queryByText('Answered by a person')).toBeNull();
  });

  it('says a person answered it once one did', async () => {
    await wrap(
      <TopicCard
        topic={{ discussionId: id(3), title: 'How far away is a star?', tag: 'question' }}
        figures={summary()}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.getByText('Answered by a person')).toBeOnTheScreen();
    expect(screen.queryByText('Open for people')).toBeNull();
  });

  it('says neither of a topic that is not a question', async () => {
    await wrap(
      <TopicCard
        topic={{ discussionId: id(4), title: 'Debate', tag: 'debate' }}
        figures={summary({ tag: 'debate' })}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.queryByText('Open for people')).toBeNull();
    expect(screen.queryByText('Answered by a person')).toBeNull();
  });
});

// --- leaving a question -------------------------------------------------------------------------

const roomController = (left: unknown = { discussionId: id(30), asked: 'queued' }) =>
  ({
    leaveQuestion: jest.fn(() => Promise.resolve(left)),
  }) as unknown as RoomController & { leaveQuestion: jest.Mock };

describe('leaving a question', () => {
  const sheet = async (view: Member, controller = roomController(), state = roomState(), onOpen = jest.fn()) => {
    await wrap(
      <QuestionsSheet
        scope={{} as AccountScope}
        view={view}
        controller={controller}
        state={state}
        visible
        onClose={jest.fn()}
        onOpen={onOpen}
      />,
    );
    return { controller, onOpen };
  };

  it('lists the questions that wait for a person and says honestly when none does', async () => {
    mockTopics.current = [
      {
        discussionId: id(30),
        kind: 'topic',
        title: 'How far away is a star?',
        tag: 'question',
        pinned: false,
        lastActivityAt: '2026-10-26T21:14:00.000Z',
        replyCount: 1,
        startedBy: person(20, 'Lena'),
        usefulCount: 0,
        answered: false,
        waiting: true,
      },
    ];
    const { onOpen } = await sheet(member({ questions: { waiting: 1, replies: [] } }));
    expect(screen.getByTestId('questions-count')).toHaveTextContent(/1 QUESTION WAITING/);
    expect(screen.getByText('Asked by Lena')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`question-${id(30)}`));
    expect(onOpen).toHaveBeenCalledWith(id(30));
  });

  it('says no question is waiting when none is, and shows no number', async () => {
    await sheet(member());
    expect(screen.getByTestId('questions-count')).toHaveTextContent(/NO QUESTION IS WAITING/);
  });

  it('leaves a question with the choices made on it: a resident now and to be told, both on to begin with', async () => {
    const { controller } = await sheet(member());
    await fireEvent.press(screen.getByTestId('question-compose'));
    expect(screen.getByTestId('question-submit')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('question-text'), 'How do astronomers know how far a star is?');
    expect(screen.getByRole('switch', { name: 'Ask Nova to answer now' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Tell me when a person answers' })).toBeChecked();
    // It says plainly that the library may not cover the question and that people in the room can answer.
    expect(
      screen.getByText(/The library may not cover it; people in the room can answer either way/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('question-submit'));
    expect(controller.leaveQuestion).toHaveBeenCalledWith({
      text: 'How do astronomers know how far a star is?',
      askNow: true,
      notify: true,
    });
    // It says that a resident is writing and that it will say it is AI.
    expect(await screen.findByTestId('question-left')).toHaveTextContent(/resident is writing.*AI/);
  });

  it('asks no resident when the asker switches it off, and tells nobody it was asked', async () => {
    const { controller } = await sheet(member(), roomController({ discussionId: id(31), asked: 'not_asked' }));
    await fireEvent.press(screen.getByTestId('question-compose'));
    await fireEvent.changeText(screen.getByTestId('question-text'), 'What is a light-year, exactly?');
    await fireEvent.press(screen.getByRole('switch', { name: 'Ask Nova to answer now' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Tell me when a person answers' }));
    await fireEvent.press(screen.getByTestId('question-submit'));
    expect(controller.leaveQuestion).toHaveBeenCalledWith({
      text: 'What is a light-year, exactly?',
      askNow: false,
      notify: false,
    });
    expect(await screen.findByTestId('question-left')).toHaveTextContent(/No resident was asked/);
  });

  it('never asks a resident for a member who keeps their messages out of what AI reads', async () => {
    const { controller } = await sheet(member({ you: { aiLevel: 'lively', notify: 'mentions', keepOut: true } }));
    await fireEvent.press(screen.getByTestId('question-compose'));
    await fireEvent.changeText(screen.getByTestId('question-text'), 'What is a light-year, exactly?');
    expect(screen.getByRole('switch', { name: 'Ask Nova to answer now' })).not.toBeChecked();
    expect(screen.getByText(/keep your messages out of what AI reads/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('question-submit'));
    expect(controller.leaveQuestion).toHaveBeenCalledWith(expect.objectContaining({ askNow: false }));
  });

  it('opens the question that was left', async () => {
    const { onOpen } = await sheet(member(), roomController({ discussionId: id(32), asked: 'resting' }));
    await fireEvent.press(screen.getByTestId('question-compose'));
    await fireEvent.changeText(screen.getByTestId('question-text'), 'Why is the night sky dark?');
    await fireEvent.press(screen.getByTestId('question-submit'));
    expect(await screen.findByTestId('question-left')).toHaveTextContent(/The residents are resting/);
    await fireEvent.press(screen.getByTestId('question-open'));
    expect(onOpen).toHaveBeenCalledWith(id(32));
  });

  it('cannot be started in a room that does not take posts', async () => {
    await sheet(member({ canPost: false }));
    expect(screen.getByTestId('question-compose')).toBeDisabled();
  });
});
