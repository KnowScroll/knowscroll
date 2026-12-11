import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { PRIVATE_ROOM_LOOKS, type AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { id, person } from './room-fixtures';
import { NewPrivateRoomSheet } from './new-private-room-sheet';

jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

type Create = (input: { name: string; look: unknown; friendPersonIds: string[] }) => Promise<unknown>;
type Sent = { commandId: string; name: string; look: unknown; friendPersonIds: string[] };

/** A scope whose friends are Ravi and Asha (Asha is the one the person talks to), and whose server makes the room it is told to. */
function scopeOf(create: Create) {
  const calls: Sent[] = [];
  const queryClient = new QueryClient();
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      conversations: {
        inbox: () => Promise.resolve({ status: 'ready', items: [{ peer: person(21, 'Asha'), conversation: {} }] }),
      },
      friendPages: {
        friends: () =>
          Promise.resolve({
            items: [
              { state: 'friends', peer: person(20, 'Ravi') },
              { state: 'friends', peer: person(21, 'Asha') },
            ],
            next: undefined,
          }),
      },
      rooms: {
        createPrivate: (input: Sent) => {
          calls.push(input);
          return create(input);
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, calls };
}

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);
const open = (scope: AccountScope, onMade = jest.fn(), onClose = jest.fn()) =>
  wrap(
    <QueryClientProvider client={(scope as unknown as { queryClient: QueryClient }).queryClient}>
      <NewPrivateRoomSheet scope={scope} visible onClose={onClose} onMade={onMade} />
    </QueryClientProvider>,
  );

describe('the New private room sheet (V6_P09)', () => {
  it('says what a private room is, lists the looks and the friends, and offers no link yet', async () => {
    const { scope } = scopeOf(() => Promise.resolve({ roomId: id(77) }));
    await open(scope);
    expect(screen.getByText('New private room')).toBeOnTheScreen();
    expect(screen.getByText('Private')).toBeOnTheScreen();
    expect(screen.getByLabelText('Name')).toBeOnTheScreen();
    expect(screen.getAllByRole('radio').map((radio) => String(radio.props.accessibilityLabel))).toEqual(
      PRIVATE_ROOM_LOOKS.map((look) => look.name),
    );
    expect(screen.getByRole('radio', { name: 'Lilac planet' })).toBeChecked();
    // The friends the person talks to come first.
    const friends = await screen.findAllByRole('checkbox');
    expect(friends.map((box) => String(box.props.accessibilityLabel))).toEqual(['Asha', 'Ravi']);
    expect(
      screen.getByText('Only people you invite can join. No AI residents. It is never shown anywhere else.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/link/i)).toBeNull();
  });

  it('makes nothing until the room has a name, then makes it with the look and the friends chosen and says where it is', async () => {
    const { scope, calls } = scopeOf(() => Promise.resolve({ roomId: id(77) }));
    const onMade = jest.fn();
    await open(scope, onMade);
    const make = screen.getByRole('button', { name: 'Make the room' });
    expect(make).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Name'), '  Sunday physics gang ');
    await fireEvent.press(screen.getByRole('radio', { name: 'Blue world' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Ravi' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Make the room' }));
    await waitFor(() => expect(onMade).toHaveBeenCalledWith(id(77)));
    expect(calls).toEqual([
      expect.objectContaining({
        name: 'Sunday physics gang',
        look: PRIVATE_ROOM_LOOKS[2]!.kit,
        friendPersonIds: [id(20)],
      }),
    ]);
  });

  it('says so when the answer was lost, and the next try is for the same room', async () => {
    const { scope, calls } = scopeOf(() => Promise.reject(new TypeError('network')));
    const onMade = jest.fn();
    await open(scope, onMade);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Gang');
    await fireEvent.press(screen.getByRole('button', { name: 'Make the room' }));
    expect(await screen.findByText(/Couldn’t confirm the room was made/)).toBeOnTheScreen();
    expect(onMade).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]?.commandId).toBe(calls[1]?.commandId);
  });

  /** Every way the platform closes a sheet: the scrim, the header's Close, and Esc, Android Back or the swipe (the modal's request). */
  const dismissEveryWay = async () => {
    await fireEvent.press(screen.getByTestId('new-private-room-sheet-scrim', { includeHiddenElements: true }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent(screen.getByTestId('new-private-room-sheet-modal'), 'requestClose');
  };

  it('closes from the scrim, Close and Back while nothing is being made', async () => {
    const { scope } = scopeOf(() => Promise.resolve({ roomId: id(77) }));
    const onClose = jest.fn();
    await open(scope, jest.fn(), onClose);
    await dismissEveryWay();
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('keeps the sheet and its command while the room is being made, whichever way it is dismissed', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { scope } = scopeOf(() => new Promise((resolve) => (answer = resolve)));
    const onClose = jest.fn();
    const onMade = jest.fn();
    await open(scope, onMade, onClose);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Gang');
    await fireEvent.press(screen.getByRole('button', { name: 'Make the room' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Making the room' })).toBeOnTheScreen());
    await dismissEveryWay();
    expect(onClose).not.toHaveBeenCalled();
    await act(() => answer({ roomId: id(77) }));
    await waitFor(() => expect(onMade).toHaveBeenCalledWith(id(77)));
  });

  it('keeps the sheet when the answer was lost, so trying again is for the same room', async () => {
    const { scope, calls } = scopeOf(() => Promise.reject(new TypeError('network')));
    const onClose = jest.fn();
    await open(scope, jest.fn(), onClose);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Gang');
    await fireEvent.press(screen.getByRole('button', { name: 'Make the room' }));
    expect(await screen.findByText(/Couldn’t confirm the room was made/)).toBeOnTheScreen();
    await dismissEveryWay();
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]?.commandId).toBe(calls[1]?.commandId);
  });

  it('lands in the room once, even when the parent renders again with a new handler', async () => {
    const { scope } = scopeOf(() => Promise.resolve({ roomId: id(77) }));
    const first = jest.fn();
    const second = jest.fn();
    const view = await open(scope, first);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Gang');
    await fireEvent.press(screen.getByRole('button', { name: 'Make the room' }));
    await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    // The room list is refreshed by making the room, so the parent renders again with a handler of its own making.
    await view.rerender(
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <QueryClientProvider client={(scope as unknown as { queryClient: QueryClient }).queryClient}>
          <NewPrivateRoomSheet scope={scope} visible onClose={jest.fn()} onMade={second} />
        </QueryClientProvider>
      </DisplayProvider>,
    );
    await act(() => undefined);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('says so when the person has no friends yet, and still lets them make the room', async () => {
    const { scope } = scopeOf(() => Promise.resolve({ roomId: id(77) }));
    (scope.api.friendPages as unknown as { friends: () => Promise<unknown> }).friends = () =>
      Promise.resolve({ items: [], next: undefined });
    await open(scope);
    expect(await screen.findByText(/haven’t got any friends here yet/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Gang');
    expect(screen.getByRole('button', { name: 'Make the room' })).toBeEnabled();
  });
});
