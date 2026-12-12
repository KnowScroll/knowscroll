import { ORPCError } from '@orpc/client';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { createNewPrivateRoom } from './new-private-room';
import { PRIVATE_ROOM_LOOKS } from './private-room-looks';
import { roomListKey } from './room';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.friend${String(n)}`,
  displayName: `Friend ${String(n)}`,
});
let counter = 3000;
const newId = () => id(counter++);

function scopeOf(create: (input: { commandId: string }) => Promise<unknown>, friends = 3) {
  const created: { commandId: string; name: string; look: unknown; friendPersonIds: string[] }[] = [];
  const queryClient = new QueryClient();
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      conversations: {
        inbox: () => Promise.resolve({ status: 'ready', items: [{ peer: person(2), conversation: {} }] }),
      },
      friendPages: {
        friends: () =>
          Promise.resolve({
            items: Array.from({ length: friends }, (_, index) => ({ state: 'friends', peer: person(index + 1) })),
            next: undefined,
          }),
      },
      rooms: {
        createPrivate: (input: { commandId: string; name: string; look: unknown; friendPersonIds: string[] }) => {
          created.push(input);
          return create(input);
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, created, queryClient };
}
const made = { operation: 'room.create-private', roomId: id(77) };
const problem = (code: 'UNPROCESSABLE_REQUEST' | 'SHARING_UNAVAILABLE', status: number) =>
  new ORPCError(code, { status, data: problemDetails(code) });

describe('making a private room (V6_P09)', () => {
  it('lists friends, the people the person talks to first, and starts on the first look with nobody chosen', async () => {
    const { scope } = scopeOf(() => Promise.resolve(made));
    const session = createNewPrivateRoom({ scope, newId });
    await session.loadFriends();
    expect(session.getState().friends.items.map((friend) => friend.personId)).toEqual([id(2), id(1), id(3)]);
    expect(session.getState()).toMatchObject({ selected: [], name: '', look: PRIVATE_ROOM_LOOKS[0]!.kit });
  });

  it('will not make a room with no name, and sends the trimmed name, the look and the chosen friends once', async () => {
    const { scope, created } = scopeOf(() => Promise.resolve(made));
    const session = createNewPrivateRoom({ scope, newId });
    await session.loadFriends();
    session.setName('   ');
    await session.create();
    expect(created).toEqual([]);
    session.setName('  Sunday physics gang ');
    session.setLook(PRIVATE_ROOM_LOOKS[2]!.kit);
    session.toggle(id(1));
    session.toggle(id(3));
    session.toggle(id(1));
    await session.create();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      name: 'Sunday physics gang',
      look: PRIVATE_ROOM_LOOKS[2]!.kit,
      friendPersonIds: [id(3)],
    });
    expect(session.getState().create).toEqual({ status: 'created', roomId: id(77) });
    // Nothing more can be changed or sent once it is made.
    session.toggle(id(1));
    await session.create();
    expect(created).toHaveLength(1);
  });

  it('keeps the name within the server’s limit', () => {
    const { scope } = scopeOf(() => Promise.resolve(made));
    const session = createNewPrivateRoom({ scope, newId });
    session.setName('x'.repeat(120));
    expect(session.getState().name).toHaveLength(80);
  });

  it('reads Talk’s room list again once the room is made, so it is there when the person lands', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(made));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const session = createNewPrivateRoom({ scope, newId });
    session.setName('Gang');
    await session.create();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: roomListKey(scope) });
  });

  it('retries the identical command after a lost answer, and a changed choice is a new command', async () => {
    let call = 0;
    const { scope, created } = scopeOf(() =>
      ++call === 1 ? Promise.reject(new Error('network')) : Promise.resolve(made),
    );
    const session = createNewPrivateRoom({ scope, newId });
    session.setName('Gang');
    session.toggle(id(1));
    await session.create();
    expect(session.getState().create.status).toBe('unconfirmed');
    // The choices are locked while the outcome is unknown.
    session.setName('Other');
    session.toggle(id(2));
    expect(session.getState()).toMatchObject({ name: 'Gang', selected: [id(1)] });
    await session.create();
    expect(created[0]?.commandId).toBe(created[1]?.commandId);
    expect(session.getState().create.status).toBe('created');
  });

  it('says plainly when the person has made all the rooms they may, and lets them change their mind', async () => {
    const { scope, created } = scopeOf(() => Promise.reject(problem('UNPROCESSABLE_REQUEST', 422)));
    const session = createNewPrivateRoom({ scope, newId });
    session.setName('Gang');
    await session.create();
    expect(session.getState().create.status).toBe('limit');
    session.setName('Gang 2');
    await session.create();
    expect(created[0]?.commandId).not.toBe(created[1]?.commandId);
  });

  it('says nothing about who when the server refuses without a reason', async () => {
    const { scope } = scopeOf(() => Promise.reject(problem('SHARING_UNAVAILABLE', 403)));
    const session = createNewPrivateRoom({ scope, newId });
    session.setName('Gang');
    session.toggle(id(1));
    await session.create();
    expect(session.getState().create.status).toBe('unavailable');
  });
});
