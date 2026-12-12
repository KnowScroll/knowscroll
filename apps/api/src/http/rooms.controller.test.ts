import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type { RoomRefusal, RoomUseCases } from '@knowscroll/backend/modules/rooms';
import { RoomsController } from './rooms.controller.js';
import { scopeGuard } from './scope-guard.js';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const accountId = id(1),
  universeId = id(2),
  roomId = id(3),
  discussionId = id(4),
  commandId = id(5);
const scope = { accountId, privacyEpoch: 2 };
const authority = { universeId, privacyEpoch: 2, actor: { kind: 'account' as const, accountId } };

async function admitted() {
  const request = { path: '/v1/rooms/list', headers: { 'x-ks-scope': `${accountId}:2` } } as unknown as Request;
  const next = vi.fn();
  await scopeGuard({
    callers: {
      resolve: () => Promise.resolve({ ...scope, universeId, sessionId: id(6), credential: 'bearer' }),
      sessionValid: () => Promise.resolve(true),
    },
    logEvent: () => undefined,
  })(request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

const refused = (code: RoomRefusal) => Promise.resolve({ kind: 'refused' as const, code });

function controllerOver(overrides: Partial<Record<keyof RoomUseCases, RoomUseCases[keyof RoomUseCases]>>) {
  const useCases = new Proxy(overrides, {
    get: (target, name: string) => target[name as keyof RoomUseCases] ?? (() => refused('unavailable')),
  }) as unknown as RoomUseCases;
  return new RoomsController(useCases);
}

describe('RoomsController', () => {
  it('hands each route the caller’s authority and the unparsed body, and returns the use case’s answer', async () => {
    const ask = vi.fn<RoomUseCases['ask']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          commandId,
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'inhabitant.ask',
          roomId,
          discussionId,
          inhabitant: 'skeptic',
          kind: 'ask',
        },
      }),
    );
    const request = await admitted();
    const input = { version: 'rooms.v1' as const, commandId, roomId, discussionId, inhabitant: 'skeptic' as const };
    const answer = await call(controllerOver({ ask }).askInhabitantRoute(request), input);
    expect(answer).toMatchObject({ operation: 'inhabitant.ask', inhabitant: 'skeptic', kind: 'ask' });
    expect(ask).toHaveBeenCalledExactlyOnceWith(authority, input);
  });

  it('serves the topics list, a mark of Useful and the dismissal of an away card to their use cases, as the caller', async () => {
    const topics = vi.fn<RoomUseCases['topics']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          readId: commandId,
          status: 'ready',
          roomId,
          sort: 'hot',
          canPost: true,
          topics: [],
        },
      }),
    );
    const markUseful = vi.fn<RoomUseCases['markUseful']>(() => refused('invalid_input'));
    const dismissAway = vi.fn<RoomUseCases['dismissAway']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          commandId,
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'room.away-dismiss',
          roomId,
        },
      }),
    );
    const request = await admitted();
    const controller = controllerOver({ topics, markUseful, dismissAway });
    const read = { version: 'rooms.v1' as const, readId: commandId, roomId, sort: 'hot' as const };
    expect(await call(controller.topicsRoute(request), read)).toMatchObject({ status: 'ready', topics: [] });
    expect(topics).toHaveBeenCalledExactlyOnceWith(authority, read);
    const mark = { version: 'rooms.v1' as const, commandId, roomId, discussionId, messageId: id(8), useful: true };
    const failure = await call(controller.markUsefulRoute(request), mark).catch((error: unknown) => error);
    expect(failure).toMatchObject({ status: problemDetails('INVALID_REQUEST').status });
    expect(markUseful).toHaveBeenCalledExactlyOnceWith(authority, mark);
    const dismissal = { version: 'rooms.v1' as const, commandId, roomId };
    expect(await call(controller.dismissAwayRoute(request), dismissal)).toMatchObject({
      operation: 'room.away-dismiss',
    });
    expect(dismissAway).toHaveBeenCalledExactlyOnceWith(authority, dismissal);
  });

  it('serves a reaction to its use case as the caller, and a refusal as one of Social’s problems', async () => {
    const react = vi.fn<RoomUseCases['react']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          commandId,
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.react',
          roomId,
          discussionId,
          messageId: id(8),
          kind: 'heart',
          present: true,
          changed: false,
        },
      }),
    );
    const request = await admitted();
    const reaction = {
      version: 'rooms.v1' as const,
      commandId,
      roomId,
      discussionId,
      messageId: id(8),
      kind: 'heart' as const,
      present: true,
    };
    expect(await call(controllerOver({ react }).reactRoute(request), reaction)).toMatchObject({
      operation: 'message.react',
      changed: false,
    });
    expect(react).toHaveBeenCalledExactlyOnceWith(authority, reaction);
    const refusing = vi.fn<RoomUseCases['react']>(() => refused('unavailable'));
    const failure = await call(controllerOver({ react: refusing }).reactRoute(request), reaction).catch(
      (error: unknown) => error,
    );
    expect(failure).toMatchObject({ status: problemDetails('SHARING_UNAVAILABLE').status });
  });

  it('serves the stations of a map and a refused command by the same rules', async () => {
    const stations = vi.fn<RoomUseCases['stations']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: { version: 'rooms.v1', scope, readId: commandId, status: 'ready', stations: [] },
      }),
    );
    const markUseful = vi.fn<RoomUseCases['markUseful']>(() => refused('rate_limited'));
    const request = await admitted();
    const controller = controllerOver({ stations, markUseful });
    const read = { version: 'rooms.v1' as const, readId: commandId };
    expect(await call(controller.stationsRoute(request), read)).toMatchObject({ status: 'ready', stations: [] });
    expect(stations).toHaveBeenCalledExactlyOnceWith(authority, read);
    const failure = await call(controller.markUsefulRoute(request), {
      version: 'rooms.v1' as const,
      commandId,
      roomId,
      discussionId,
      messageId: id(8),
      useful: true,
    }).catch((error: unknown) => error);
    expect(failure).toMatchObject({ status: problemDetails('TOO_MANY_REQUESTS').status });
  });

  it('hands a member’s own settings and the lease of an open room to their use cases, as the caller', async () => {
    const setPreferences = vi.fn<RoomUseCases['setPreferences']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          commandId,
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'room.preferences',
          roomId,
          you: { aiLevel: 'off', notify: 'mentions', keepOut: true },
        },
      }),
    );
    const setPresence = vi.fn<RoomUseCases['setPresence']>(() =>
      Promise.resolve({ kind: 'ok', value: { version: 'rooms.v1', scope, roomId, state: 'here' } }),
    );
    const request = await admitted();
    const controller = controllerOver({ setPreferences, setPresence });
    const preferences = { version: 'rooms.v1' as const, commandId, roomId, aiLevel: 'off' as const, keepOut: true };
    expect(await call(controller.preferencesRoute(request), preferences)).toMatchObject({
      you: { aiLevel: 'off', notify: 'mentions', keepOut: true },
    });
    expect(setPreferences).toHaveBeenCalledExactlyOnceWith(authority, preferences);
    const presence = { version: 'rooms.v1' as const, roomId, state: 'here' as const };
    expect(await call(controller.presenceRoute(request), presence)).toMatchObject({ state: 'here' });
    expect(setPresence).toHaveBeenCalledExactlyOnceWith(authority, presence);
    // A person who is not a member of the room is refused in the one shape every room refusal has.
    const refusedPresence = await call(
      controllerOver({ setPresence: () => refused('unavailable') }).presenceRoute(request),
      presence,
    ).catch((error: unknown) => error);
    expect(refusedPresence).toMatchObject({ status: problemDetails('SHARING_UNAVAILABLE').status });
  });

  it('serves the channel list, the people panel and the read mark to their use cases, as the caller', async () => {
    const channels = vi.fn<RoomUseCases['channels']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          version: 'rooms.v1',
          scope,
          readId: commandId,
          status: 'ready',
          roomId,
          channels: [
            {
              discussionId,
              kind: 'general',
              title: 'General',
              isNew: true,
              lastActivityAt: '2026-10-24T08:00:00.000Z',
              replyCount: 3,
            },
          ],
          threads: { rows: [], total: 0 },
        },
      }),
    );
    const members = vi.fn<RoomUseCases['members']>(() => refused('unavailable'));
    const markRead = vi.fn<RoomUseCases['markRead']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: { version: 'rooms.v1', scope, roomId, discussionId, readThroughSequence: 5 },
      }),
    );
    const request = await admitted();
    const controller = controllerOver({ channels, members, markRead });
    const read = { version: 'rooms.v1' as const, readId: commandId, roomId };
    expect(await call(controller.channelsRoute(request), read)).toMatchObject({
      status: 'ready',
      channels: [{ kind: 'general', isNew: true }],
    });
    expect(channels).toHaveBeenCalledExactlyOnceWith(authority, read);
    // A person who is not a member is refused in the one shape every room refusal has.
    const failure = await call(controller.membersRoute(request), read).catch((error: unknown) => error);
    expect(failure).toMatchObject({ status: problemDetails('SHARING_UNAVAILABLE').status });
    expect(members).toHaveBeenCalledExactlyOnceWith(authority, read);
    const mark = { version: 'rooms.v1' as const, roomId, discussionId, throughSequence: 5 };
    expect(await call(controller.markReadRoute(request), mark)).toMatchObject({ readThroughSequence: 5 });
    expect(markRead).toHaveBeenCalledExactlyOnceWith(authority, mark);
  });

  it('serves the maker’s five commands to their use cases as the caller, and says why a sixth room is refused', async () => {
    const receipt = {
      version: 'rooms.v1' as const,
      scope,
      commandId,
      recordedAt: '2026-10-24T08:00:00.000Z',
      replayed: false,
      outcome: 'accepted' as const,
      roomId,
    };
    const createPrivateRoom = vi.fn<RoomUseCases['createPrivateRoom']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.create-private' } }),
    );
    const renameRoom = vi.fn<RoomUseCases['renameRoom']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.rename' } }),
    );
    const setRoomLook = vi.fn<RoomUseCases['setRoomLook']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.look' } }),
    );
    const setInvitesOpen = vi.fn<RoomUseCases['setInvitesOpen']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.invites-open', open: false } }),
    );
    const removeMember = vi.fn<RoomUseCases['removeMember']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.remove-member' } }),
    );
    const request = await admitted();
    const controller = controllerOver({ createPrivateRoom, renameRoom, setRoomLook, setInvitesOpen, removeMember });
    const look = {
      palette: { ground: 'midnight' as const, accent: 'sun' as const, ink: 'cream' as const },
      emblem: { frame: 'circle' as const, glyph: 'ringed-planet' as const },
      motif: 'constellation' as const,
      motion: 'twinkle' as const,
      cast: { explainer: 'star' as const, skeptic: 'hourglass' as const },
    };
    const make = { version: 'rooms.v1' as const, commandId, name: 'Sunday gang', look, friendPersonIds: [id(9)] };
    expect(await call(controller.createPrivateRoute(request), make)).toMatchObject({
      operation: 'room.create-private',
    });
    expect(createPrivateRoom).toHaveBeenCalledExactlyOnceWith(authority, make);
    const rename = { version: 'rooms.v1' as const, commandId, roomId, name: 'New name' };
    expect(await call(controller.renameRoute(request), rename)).toMatchObject({ operation: 'room.rename' });
    expect(renameRoom).toHaveBeenCalledExactlyOnceWith(authority, rename);
    const setLook = { version: 'rooms.v1' as const, commandId, roomId, look };
    expect(await call(controller.setLookRoute(request), setLook)).toMatchObject({ operation: 'room.look' });
    expect(setRoomLook).toHaveBeenCalledExactlyOnceWith(authority, setLook);
    const invites = { version: 'rooms.v1' as const, commandId, roomId, open: false };
    expect(await call(controller.setInvitesOpenRoute(request), invites)).toMatchObject({ open: false });
    expect(setInvitesOpen).toHaveBeenCalledExactlyOnceWith(authority, invites);
    const removal = { version: 'rooms.v1' as const, commandId, roomId, personId: id(9) };
    expect(await call(controller.removeMemberRoute(request), removal)).toMatchObject({
      operation: 'room.remove-member',
    });
    expect(removeMember).toHaveBeenCalledExactlyOnceWith(authority, removal);
    // The sixth room: a closed problem the person can act on, and nothing else about why.
    const sixth = await call(
      controllerOver({ createPrivateRoom: () => refused('limit_reached') }).createPrivateRoute(request),
      make,
    ).catch((error: unknown) => error);
    expect(sixth).toMatchObject({
      code: 'UNPROCESSABLE_REQUEST',
      status: problemDetails('UNPROCESSABLE_REQUEST').status,
    });
  });

  it('serves delete, the invite link’s three commands and the link page’s read to their use cases as the caller', async () => {
    const receipt = {
      version: 'rooms.v1' as const,
      scope,
      commandId,
      recordedAt: '2026-12-12T08:00:00.000Z',
      replayed: false,
      outcome: 'accepted' as const,
      roomId,
    };
    const token = `ksri_${'A'.repeat(43)}`;
    const deleteRoom = vi.fn<RoomUseCases['deleteRoom']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.delete' } }),
    );
    const createRoomLink = vi.fn<RoomUseCases['createRoomLink']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: {
          acceptance: {
            ...receipt,
            operation: 'room.link-create',
            linkId: id(7),
            expiresAt: '2026-12-19T08:00:00.000Z',
          },
          delivery: { status: 'available', token },
        },
      }),
    );
    const revokeRoomLink = vi.fn<RoomUseCases['revokeRoomLink']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...receipt, operation: 'room.link-revoke' } }),
    );
    const resolveRoomLink = vi.fn<RoomUseCases['resolveRoomLink']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: { version: 'rooms.v1', readId: id(8), scope, status: 'unavailable' },
      }),
    );
    const joinRoomByLink = vi.fn<RoomUseCases['joinRoomByLink']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: { version: 'rooms.v1', scope, commandId, outcome: 'refused', reason: 'room_full' },
      }),
    );
    const request = await admitted();
    const controller = controllerOver({ deleteRoom, createRoomLink, revokeRoomLink, resolveRoomLink, joinRoomByLink });
    const command = { version: 'rooms.v1' as const, commandId, roomId };
    expect(await call(controller.deleteRoomRoute(request), command)).toMatchObject({ operation: 'room.delete' });
    expect(deleteRoom).toHaveBeenCalledExactlyOnceWith(authority, command);
    expect(await call(controller.createLinkRoute(request), command)).toMatchObject({
      acceptance: { operation: 'room.link-create' },
      delivery: { status: 'available', token },
    });
    expect(createRoomLink).toHaveBeenCalledExactlyOnceWith(authority, command);
    expect(await call(controller.revokeLinkRoute(request), command)).toMatchObject({ operation: 'room.link-revoke' });
    expect(revokeRoomLink).toHaveBeenCalledExactlyOnceWith(authority, command);
    const read = { version: 'rooms.v1' as const, readId: id(8), token };
    expect(await call(controller.resolveLinkRoute(request), read)).toMatchObject({ status: 'unavailable' });
    expect(resolveRoomLink).toHaveBeenCalledExactlyOnceWith(authority, read);
    const join = { version: 'rooms.v1' as const, commandId, token };
    // A real link that cannot be used is an answer with its reason, not a problem: the closed set has no word for it.
    expect(await call(controller.joinByLinkRoute(request), join)).toMatchObject({
      outcome: 'refused',
      reason: 'room_full',
    });
    expect(joinRoomByLink).toHaveBeenCalledExactlyOnceWith(authority, join);
    // Every other refusal is the usual closed problem, and the secret never comes back in one.
    const failure = (await call(
      controllerOver({ joinRoomByLink: () => refused('unavailable') }).joinByLinkRoute(request),
      join,
    ).catch((error: unknown) => error)) as { code: string; data: Record<string, unknown> };
    expect(failure).toMatchObject({ code: 'SHARING_UNAVAILABLE' });
    expect(JSON.stringify(failure)).not.toContain(token);
  });

  it.each([
    ['invalid_input', 'INVALID_REQUEST'],
    ['command_key_reused', 'COMMAND_KEY_REUSED'],
    ['rate_limited', 'TOO_MANY_REQUESTS'],
    ['unavailable', 'SHARING_UNAVAILABLE'],
    ['limit_reached', 'UNPROCESSABLE_REQUEST'],
  ] as const)('answers a %s refusal with the closed Social problem %s and nothing else', async (code, problem) => {
    const status = problemDetails(problem).status;
    const send = vi.fn<RoomUseCases['send']>(() => refused(code));
    const request = await admitted();
    const failure = await call(controllerOver({ send }).sendRoute(request), {
      version: 'rooms.v1' as const,
      commandId,
      roomId,
      discussionId,
      body: { kind: 'text' as const, text: 'hello' },
    }).catch((error: unknown) => error as { code: string; status: number; data: Record<string, unknown> });
    expect(failure).toMatchObject({ code: problem, status });
    expect(Object.keys((failure as { data: Record<string, unknown> }).data).sort()).toEqual(
      ['code', 'status', 'title', 'type'].sort(),
    );
  });
});
