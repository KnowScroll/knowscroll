import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { ApiConfig } from '@knowscroll/backend/infrastructure/config';
import type { ScopeNotice } from '@knowscroll/backend/infrastructure/notices';
import type { Caller } from '../http/callers.js';
import { ScopeGateway } from './scope.gateway.js';

/**
 * Who hears a room hint, and how many reads that takes. The sockets, the session read and the membership read are in-test
 * stand-ins; the statements behind the two reads are tested in `tests/integration/modules/rooms-listeners.test.ts`, and the
 * whole path over a real socket in `tests/integration/release/rooms-http.test.ts`.
 */
const roomId = randomUUID();
const notice = (revision = 1): ScopeNotice => ({
  v: 1,
  scope: { kind: 'room', id: roomId },
  revision,
  eventId: randomUUID(),
});

function callerFor(accountId: string = randomUUID()): Caller {
  return { accountId, universeId: randomUUID(), privacyEpoch: 1, sessionId: randomUUID(), credential: 'bearer' };
}

interface Listener {
  readonly caller: Caller | undefined;
  readonly heard: string[];
  readonly socket: object;
}

function listener(caller: Caller | undefined, options: { readonly broken?: boolean } = {}): Listener {
  const heard: string[] = [];
  return {
    caller,
    heard,
    socket: {
      data: { caller },
      emit(event: string, hint: { revision?: number }) {
        if (options.broken) throw new Error('CI: this socket cannot be written to');
        heard.push(hint.revision === undefined ? event : `${event}:${String(hint.revision)}`);
      },
      leave: () => heard.push('left'),
      disconnect: () => heard.push('disconnected'),
    },
  };
}

/** A gateway whose rooms, sessions and memberships are the given ones, as they are when a read asks. */
function world(listeners: readonly Listener[]) {
  const callers = listeners.flatMap(({ caller }) => caller ?? []);
  const live = new Set(callers.map((caller) => caller.sessionId));
  const members = new Set(callers.map((caller) => caller.accountId));
  const signedIn = vi.fn((asked: readonly Caller[]) =>
    Promise.resolve(new Set(asked.filter((caller) => live.has(caller.sessionId)))),
  );
  const readRoomMembersAmong = vi.fn((accountIds: readonly string[], asked: string) =>
    Promise.resolve(new Set(asked === roomId ? accountIds.filter((id) => members.has(id)) : [])),
  );
  const single = vi.fn(() => Promise.reject(new Error('CI: a room hint asks for all its listeners together')));
  const unused = () => Promise.reject(new Error('CI: not part of a room hint'));
  const logged: string[] = [];
  const gateway = new ScopeGateway(
    { resolve: unused, sessionValid: single, signedIn },
    single,
    unused,
    single,
    readRoomMembersAmong,
    unused,
    unused,
    unused,
    { socketAuthorisationCacheMs: 30_000 } as ApiConfig,
    (event, fields) => logged.push(`${event}:${String((fields as { reasonCode?: string }).reasonCode)}`),
  );
  Object.assign(gateway, {
    server: { in: () => ({ fetchSockets: () => Promise.resolve(listeners.map(({ socket }) => socket)) }) },
  });
  return {
    live,
    members,
    signedIn,
    readRoomMembersAmong,
    single,
    logged,
    /** Relays the notices as the LISTEN relay does, and returns when everything they caused has happened. */
    relay: async (...notices: ScopeNotice[]) => {
      for (const each of notices) gateway.onNotice(each);
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

describe('a room hint', () => {
  it.each([1, 10, 50])('asks once for the sessions and once for the memberships of %i listeners', async (count) => {
    const listeners = Array.from({ length: count }, () => listener(callerFor()));
    const { relay, signedIn, readRoomMembersAmong, single } = world(listeners);
    await relay(notice(7));
    expect(listeners.map(({ heard }) => heard)).toEqual(listeners.map(() => ['scope_changed:7']));
    expect(signedIn).toHaveBeenCalledTimes(1);
    expect(readRoomMembersAmong).toHaveBeenCalledTimes(1);
    expect(single).not.toHaveBeenCalled();
  });

  it('gives each socket its own answer: a hint, the end of the subscription, or a disconnect', async () => {
    const twoDevices = randomUUID();
    const member = listener(callerFor());
    const phone = listener(callerFor(twoDevices));
    const signedOutLaptop = listener(callerFor(twoDevices));
    const removed = listener(callerFor());
    const signedOutAndRemoved = listener(callerFor());
    const unknown = listener(undefined);
    const last = listener(callerFor());
    const { relay, live, members, readRoomMembersAmong, logged } = world([
      member,
      phone,
      signedOutLaptop,
      removed,
      signedOutAndRemoved,
      unknown,
      last,
    ]);
    live.delete(signedOutLaptop.caller?.sessionId ?? '');
    live.delete(signedOutAndRemoved.caller?.sessionId ?? '');
    members.delete(removed.caller?.accountId ?? '');
    members.delete(signedOutAndRemoved.caller?.accountId ?? '');
    await relay(notice(3));
    expect(member.heard).toEqual(['scope_changed:3']);
    expect(phone.heard).toEqual(['scope_changed:3']);
    expect(signedOutLaptop.heard).toEqual(['disconnected']);
    expect(removed.heard).toEqual(['left', 'scope_revoked']);
    expect(signedOutAndRemoved.heard).toEqual(['disconnected']);
    expect(unknown.heard).toEqual(['disconnected']);
    expect(last.heard).toEqual(['scope_changed:3']);
    // Each account is asked about once, and an account with no valid session not at all.
    expect(readRoomMembersAmong.mock.calls).toEqual([
      [[member, phone, removed, last].map(({ caller }) => caller?.accountId), roomId],
    ]);
    expect(logged.sort()).toEqual([
      'realtime.subscription_refused:REVOKED',
      'realtime.subscription_refused:SESSION_INVALID',
      'realtime.subscription_refused:SESSION_INVALID',
      'realtime.subscription_refused:SESSION_INVALID',
    ]);
  });

  it('remembers no answer: what ended after one hint is refused at the next', async () => {
    const [stays, leaves, signsOut] = [listener(callerFor()), listener(callerFor()), listener(callerFor())];
    const { relay, live, members, signedIn, readRoomMembersAmong } = world([stays, leaves, signsOut]);
    await relay(notice(1));
    members.delete(leaves.caller?.accountId ?? '');
    live.delete(signsOut.caller?.sessionId ?? '');
    await relay(notice(2));
    expect(stays.heard).toEqual(['scope_changed:1', 'scope_changed:2']);
    expect(leaves.heard).toEqual(['scope_changed:1', 'left', 'scope_revoked']);
    expect(signsOut.heard).toEqual(['scope_changed:1', 'disconnected']);
    expect(signedIn).toHaveBeenCalledTimes(2);
    expect(readRoomMembersAmong).toHaveBeenCalledTimes(2);
  });

  it('refuses a person removed after their session was read and before their membership is', async () => {
    const [stays, removed] = [listener(callerFor()), listener(callerFor())];
    const { relay, members, signedIn } = world([stays, removed]);
    signedIn.mockImplementationOnce((asked) => {
      members.delete(removed.caller?.accountId ?? '');
      return Promise.resolve(new Set(asked));
    });
    await relay(notice());
    expect(stays.heard).toEqual(['scope_changed:1']);
    expect(removed.heard).toEqual(['left', 'scope_revoked']);
  });

  it('reaches every socket once per notice, in the order of the notices', async () => {
    const listeners = Array.from({ length: 5 }, () => listener(callerFor()));
    const { relay } = world(listeners);
    await relay(notice(1), notice(2), notice(3));
    for (const { heard } of listeners) expect(heard).toEqual(['scope_changed:1', 'scope_changed:2', 'scope_changed:3']);
  });

  it.each(['signedIn', 'readRoomMembersAmong'] as const)(
    'reaches nobody when the read %s fails, says so once, and the next hint asks again',
    async (read) => {
      const listeners = [listener(callerFor()), listener(callerFor())];
      const { relay, logged, ...reads } = world(listeners);
      reads[read].mockRejectedValueOnce(new Error('CI: the database is away'));
      await relay(notice(1));
      expect(listeners.map(({ heard }) => heard)).toEqual([[], []]);
      expect(logged).toEqual(['realtime.relay_failed:RELAY_FAILED']);
      await relay(notice(2));
      expect(listeners.map(({ heard }) => heard)).toEqual([['scope_changed:2'], ['scope_changed:2']]);
    },
  );

  it('still reaches the others when one socket cannot be written to', async () => {
    const [before, broken, after] = [
      listener(callerFor()),
      listener(callerFor(), { broken: true }),
      listener(callerFor()),
    ];
    const { relay, logged } = world([before, broken, after]);
    await relay(notice());
    expect(before.heard).toEqual(['scope_changed:1']);
    expect(after.heard).toEqual(['scope_changed:1']);
    expect(logged).toEqual(['realtime.relay_failed:RELAY_FAILED']);
  });

  it('reads nothing when nobody listens, and no membership when nobody is signed in', async () => {
    const nobody = world([]);
    await nobody.relay(notice());
    expect(nobody.signedIn).not.toHaveBeenCalled();
    const signedOut = listener(callerFor());
    const room = world([signedOut]);
    room.live.clear();
    await room.relay(notice());
    expect(signedOut.heard).toEqual(['disconnected']);
    expect(room.readRoomMembersAmong).not.toHaveBeenCalled();
  });
});
