import { ORPCError } from '@orpc/client';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { roomListKey } from './room';
import { makeRoomLink } from './room-link-make';
import { createRoomLinkPage } from './room-links';

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomId = id(1);
const token = `ksri_${'T'.repeat(43)}`;
const unavailable = () =>
  new ORPCError('SHARING_UNAVAILABLE', { status: 403, data: problemDetails('SHARING_UNAVAILABLE') });
let counter = 100;
const newId = () => id(counter++);

type Api = Record<string, (input: never) => Promise<unknown>>;
function scopeOf(rooms: Api) {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  const wrapped = Object.fromEntries(
    Object.entries(rooms).map(([name, handler]) => [
      name,
      (input: never) => {
        calls.push({ name, input });
        return handler(input);
      },
    ]),
  );
  const queryClient = new QueryClient();
  const scope = {
    active: true,
    api: { rooms: wrapped },
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
  } as unknown as AccountScope;
  return { scope, calls, queryClient };
}
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const created = (delivery: object) => ({
  acceptance: { operation: 'room.link-create', roomId, linkId: id(9), expiresAt: '2026-12-19T10:00:00.000Z' },
  delivery,
});
const available = {
  name: 'Sunday gang',
  identity: undefined,
  maker: person(10, 'Mira'),
  faces: [person(11, 'Ravi'), person(12, 'Asha')],
  memberCount: 3,
};

describe('making a link for a room', () => {
  it('returns the secret and when it ends, with a command of its own each time', async () => {
    const { scope, calls } = scopeOf({
      createLink: () => Promise.resolve(created({ status: 'available', token })),
    });
    expect(await makeRoomLink(scope, newId, roomId)).toEqual({
      status: 'made',
      token,
      expiresAt: '2026-12-19T10:00:00.000Z',
    });
    await makeRoomLink(scope, newId, roomId);
    // A replay of one command never carries the secret again, so every try is a new command.
    expect(calls[0]?.input['commandId']).not.toBe(calls[1]?.input['commandId']);
    expect(calls[0]?.input).toMatchObject({ roomId, version: 'rooms.v1' });
  });

  it('says so when the secret did not come, the room refuses or nothing answered', async () => {
    expect(
      await makeRoomLink(
        scopeOf({ createLink: () => Promise.resolve(created({ status: 'unavailable' })) }).scope,
        newId,
        roomId,
      ),
    ).toEqual({ status: 'failed' });
    expect(
      await makeRoomLink(scopeOf({ createLink: () => Promise.reject(unavailable()) }).scope, newId, roomId),
    ).toEqual({ status: 'unavailable' });
    expect(
      await makeRoomLink(scopeOf({ createLink: () => Promise.reject(new TypeError('network')) }).scope, newId, roomId),
    ).toEqual({ status: 'offline' });
  });
});

describe('the page a link opens', () => {
  it('reads what the link shows, without joining', async () => {
    const { scope, calls } = scopeOf({ resolveLink: () => Promise.resolve({ status: 'available', ...available }) });
    const page = createRoomLinkPage({ scope, newId, token });
    expect(page.getState().preview.status).toBe('loading');
    await page.load();
    expect(page.getState().preview).toMatchObject({ status: 'ready', link: { name: 'Sunday gang', memberCount: 3 } });
    expect(page.getState().join).toEqual({ status: 'idle' });
    expect(calls.map((call) => call.name)).toEqual(['resolveLink']);
    expect(calls[0]?.input).toMatchObject({ token });
  });

  it('says "unavailable" for a link that cannot be used, and "failed" when nothing answered', async () => {
    const closed = createRoomLinkPage({
      scope: scopeOf({ resolveLink: () => Promise.resolve({ status: 'unavailable' }) }).scope,
      newId,
      token,
    });
    await closed.load();
    expect(closed.getState().preview.status).toBe('unavailable');
    const gone = createRoomLinkPage({
      scope: scopeOf({ resolveLink: () => Promise.reject(unavailable()) }).scope,
      newId,
      token,
    });
    await gone.load();
    expect(gone.getState().preview.status).toBe('unavailable');
    const offline = createRoomLinkPage({
      scope: scopeOf({ resolveLink: () => Promise.reject(new TypeError('network')) }).scope,
      newId,
      token,
    });
    await offline.load();
    expect(offline.getState().preview.status).toBe('failed');
  });

  it('joins, says which room, and has Talk read its list again', async () => {
    const { scope, calls, queryClient } = scopeOf({
      resolveLink: () => Promise.resolve({ status: 'available', ...available }),
      joinByLink: () => Promise.resolve({ outcome: 'accepted', operation: 'room.link-join', roomId, joined: true }),
    });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const page = createRoomLinkPage({ scope, newId, token });
    await page.load();
    await page.join();
    expect(page.getState().join).toEqual({ status: 'joined', roomId });
    expect(calls.find((call) => call.name === 'joinByLink')?.input).toMatchObject({ token });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: roomListKey(scope) });
  });

  it.each([
    ['link_expired', 'expired'],
    ['link_revoked', 'turned_off'],
    ['room_full', 'full'],
  ] as const)('tells a holder exactly when a real link is refused as %s', async (reason, said) => {
    const { scope } = scopeOf({
      resolveLink: () => Promise.resolve({ status: 'available', ...available }),
      joinByLink: () => Promise.resolve({ outcome: 'refused', commandId: id(5), reason }),
    });
    const page = createRoomLinkPage({ scope, newId, token });
    await page.load();
    await page.join();
    expect(page.getState().join).toEqual({ status: 'refused', reason: said });
  });

  it('says only "unavailable" when the room refuses without a reason, and keeps no secret in its state', async () => {
    const { scope } = scopeOf({
      resolveLink: () => Promise.resolve({ status: 'available', ...available }),
      joinByLink: () => Promise.reject(unavailable()),
    });
    const page = createRoomLinkPage({ scope, newId, token });
    await page.load();
    await page.join();
    expect(page.getState().join).toEqual({ status: 'refused', reason: 'unavailable' });
    expect(JSON.stringify(page.getState())).not.toContain(token);
  });

  it('retries an unconfirmed join with the same command, so a second try cannot join twice', async () => {
    let attempts = 0;
    const { scope, calls } = scopeOf({
      resolveLink: () => Promise.resolve({ status: 'available', ...available }),
      joinByLink: () =>
        ++attempts === 1
          ? Promise.reject(new TypeError('network'))
          : Promise.resolve({ outcome: 'accepted', operation: 'room.link-join', roomId, joined: true, replayed: true }),
    });
    const page = createRoomLinkPage({ scope, newId, token });
    await page.load();
    await page.join();
    expect(page.getState().join).toEqual({ status: 'unconfirmed' });
    await page.join();
    expect(page.getState().join).toEqual({ status: 'joined', roomId });
    const commands = calls.filter((call) => call.name === 'joinByLink').map((call) => call.input['commandId']);
    expect(commands[0]).toBe(commands[1]);
  });

  it('does nothing once its account scope has ended', async () => {
    const { scope } = scopeOf({ resolveLink: () => Promise.resolve({ status: 'available', ...available }) });
    const page = createRoomLinkPage({ scope, newId, token });
    (scope as { active: boolean }).active = false;
    await page.load();
    expect(page.getState().preview.status).toBe('loading');
  });
});
