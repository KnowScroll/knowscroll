import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { MatchInvite } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { MatchInviteCard } from './match-invite-card';
import { engineRoom, id, inhabitants, person } from './room-fixtures';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
}));
/** What the answer comes to when a test says so, as the client-core call reports it; otherwise the real call over the test scope. */
let mockOutcome: unknown;
jest.mock('@knowscroll/client-core', () => {
  const actual: { answerMatchInvite: (...args: never[]) => Promise<unknown> } =
    jest.requireActual('@knowscroll/client-core');
  return {
    ...actual,
    answerMatchInvite: (...args: never[]) =>
      mockOutcome === undefined ? actual.answerMatchInvite(...args) : Promise.resolve(mockOutcome),
  };
});

const invite = (room: Partial<MatchInvite['room']> = {}, patch: Partial<MatchInvite> = {}): MatchInvite => ({
  inviteId: id(40),
  roomId: engineRoom.roomId,
  sentAt: '2026-12-10T21:00:00.000Z',
  expiresAt: '2026-12-13T21:00:00.000Z',
  room: {
    name: 'Black Hole Hours',
    description: 'For five people who keep reading about black holes and how stars die. You don’t know each other yet.',
    look: engineRoom.identity.kit,
    topic: { kind: 'planet', id: 'black-holes', title: 'Black holes' },
    open: false,
    full: false,
    closedToYou: false,
    readers: 5,
    yes: 2,
    yesPeople: [person(51, 'Lena'), person(52, 'Omar')],
    residents: inhabitants.map((resident, index) => ({
      ...resident,
      name: index === 0 ? 'Vega' : 'Rook',
    })),
    ...room,
  },
  ...patch,
});

type Answer = (input: { inviteId: string; answer: 'yes' | 'no' }) => Promise<unknown>;
function scopeOf(answer: Answer) {
  const answers: { inviteId: string; answer: string }[] = [];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidated = jest.spyOn(queryClient, 'invalidateQueries');
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      matchmaker: {
        answerInvite: (input: { inviteId: string; answer: 'yes' | 'no' }) => {
          answers.push(input);
          return answer(input);
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, answers, queryClient, invalidated };
}
const answered = (joined: boolean, answer: 'yes' | 'no' = 'yes') => ({
  version: 'matchmaker.v1',
  inviteId: id(40),
  answer,
  joined,
  ...(joined ? { roomId: engineRoom.roomId } : {}),
});

const show = async (scope: AccountScope, queryClient: QueryClient, card: MatchInvite) =>
  render(
    <QueryClientProvider client={queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <MatchInviteCard scope={scope} invite={card} />
      </DisplayProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockPush.mockClear();
  mockOutcome = undefined;
});

describe('the card for a room you were matched into (V6_P02)', () => {
  it('shows the room’s own words, how many readers and who said yes, and what lives there', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(true)));
    await show(scope, queryClient, invite());
    const card = screen.getByLabelText('A room for you: Black Hole Hours');
    expect(within(card).getByText('Matched by KnowScroll')).toBeOnTheScreen();
    expect(within(card).getByText('New room')).toBeOnTheScreen();
    expect(within(card).getByText('Matched · 5 readers · 2 said yes')).toBeOnTheScreen();
    expect(within(card).getByText('Black Hole Hours')).toBeOnTheScreen();
    expect(within(card).getByText(/^For five people who keep reading about black holes/)).toBeOnTheScreen();
    expect(within(card).getByText('Lena and Omar are in. 2 more invited.')).toBeOnTheScreen();
    expect(within(card).getByText('Living here')).toBeOnTheScreen();
    expect(within(card).getByText('Vega')).toBeOnTheScreen();
    expect(within(card).getByText('Rook')).toBeOnTheScreen();
    expect(within(card).getAllByRole('img', { name: 'resident, AI' })).toHaveLength(2);
    expect(within(card).getByText('Explains, with finds from the library')).toBeOnTheScreen();
    expect(within(card).getByText('The invite lasts 3 days. Nobody sees why you were matched.')).toBeOnTheScreen();
  });

  it('says nothing of why anyone was matched: no topic keys, no reads, no friends', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(true)));
    await show(scope, queryClient, invite());
    expect(screen.queryByText(/black-holes/)).toBeNull();
    expect(screen.queryByText(/because|score|closeness|you read/i)).toBeNull();
  });

  it('answers yes once, then opens the room at its # general', async () => {
    const { scope, queryClient, answers, invalidated } = scopeOf(() => Promise.resolve(answered(true)));
    await show(scope, queryClient, invite());
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/rooms/${engineRoom.roomId}`));
    expect(answers).toEqual([{ version: 'matchmaker.v1', inviteId: id(40), answer: 'yes' }]);
    // Talk reads its rooms and its invitations again: the card goes, the room is listed.
    expect(invalidated).toHaveBeenCalled();
  });

  it('says a yes that waits for a second reader is kept, and shows no Join button again', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite());
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    expect(await screen.findByText('You said yes. The room opens when a second reader does.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join the room' })).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows a card whose answer is already yes as waiting, with Not now still there', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false, 'no')));
    await show(scope, queryClient, invite({}, { answer: 'yes' }));
    expect(screen.getByText('You said yes. The room opens when a second reader does.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join the room' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeOnTheScreen();
  });

  it('puts the card away on Not now, and opens nothing', async () => {
    const { scope, queryClient, answers } = scopeOf(() => Promise.resolve(answered(false, 'no')));
    await show(scope, queryClient, invite());
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByTestId('match-invite')).toBeNull());
    expect(answers).toEqual([{ version: 'matchmaker.v1', inviteId: id(40), answer: 'no' }]);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('says plainly when the invitation is gone or could not be answered, and keeps the card for a retry', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.reject(new TypeError('fetch failed')));
    await show(scope, queryClient, invite());
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    expect(await screen.findByText('Couldn’t reach KnowScroll.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Join the room' })).toBeOnTheScreen();
  });

  it('says an open room with no place left is full, and offers Not now but no Join button', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite({ open: true, full: true }));
    expect(screen.getByText('This room is full now.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join the room' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeOnTheScreen();
  });

  it('says a room with someone in it who is in a block with you is no longer open to you, and no more', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite({ open: true, closedToYou: true }, { answer: 'yes' }));
    expect(screen.getByText('This room is no longer open to you.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Join the room' })).toBeNull();
    expect(screen.queryByText(/block/i)).toBeNull();
    // Their yes is kept, but "waiting for a second reader" would be untrue of a room that is open.
    expect(screen.queryByTestId('match-invite-waiting')).toBeNull();
  });

  it('says why a yes did not join, in the card, from the word the answer came with', async () => {
    mockOutcome = { kind: 'done', joined: false, notJoined: 'closed_to_you' };
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite({ open: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    expect(await screen.findByText('This room is no longer open to you.')).toBeOnTheScreen();
    expect(screen.queryByTestId('match-invite-waiting')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join the room' })).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('says a full room is full when a yes finds no place', async () => {
    mockOutcome = { kind: 'done', joined: false, notJoined: 'full' };
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite({ open: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    expect(await screen.findByText('This room is full now.')).toBeOnTheScreen();
    expect(screen.queryByTestId('match-invite-waiting')).toBeNull();
  });

  it('says what to do at the limit of rooms, and keeps the card for when there is a place', async () => {
    mockOutcome = { kind: 'limit_reached' };
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(false)));
    await show(scope, queryClient, invite());
    await fireEvent.press(screen.getByRole('button', { name: 'Join the room' }));
    expect(
      await screen.findByText(/You are in as many matched rooms as you can be\. Leave one to join this one\./),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Join the room' })).toBeOnTheScreen();
  });

  it('says how long the invite lasts from the invitation itself', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(answered(true)));
    await show(scope, queryClient, invite({}, { expiresAt: '2026-12-11T21:00:00.000Z' }));
    expect(screen.getByText('The invite lasts 1 day. Nobody sees why you were matched.')).toBeOnTheScreen();
  });
});
