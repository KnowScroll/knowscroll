import type { Page } from '@playwright/test';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { id } from './encounter-fixture';

/**
 * A private room over labelled HTTP fixtures (no backend): Talk with no room, the "New private room" sheet's friends, the commands that
 * make a room and invite into it, and then the room as a maker or another member reads it (no topic, no residents, no limits). The
 * room's links: making one, stopping it, what the page of a link shows and what joining by it answers; and deleting the room. Authored
 * names, never product data.
 */
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'private-room@fixture.test' };
const scope = { accountId: account.accountId, privacyEpoch: 1 };
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(30 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const mira = person(0, 'Mira');
const ravi = person(1, 'Ravi');
const asha = person(2, 'Asha');
const omar = person(3, 'Omar');
const generalId = id(701);
const linkId = id(702);

/** The one secret the fixture's room link carries. Made up for the test; no real link ever looks like this. */
export const privateRoomLinkToken = `ksri_${'T'.repeat(43)}`;

/** The room as the fixture makes it: Mira's, with the first look unless the request chose another. */
export const privateRoomId = id(700);

export interface PrivateRoomCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

export interface PrivateRoomFixtureOptions {
  /** Who reads: the person who made the room (Mira) or another member (Ravi). */
  readonly viewer: 'maker' | 'member';
  /** The room exists from the start (the member's case); otherwise the person makes it from Talk. */
  readonly exists: boolean;
  /**
   * What the page of the room's link answers: what it shows (`resolve`, `available` by default) and what joining by it does (`join`,
   * `accepted` by default). A person who joins by it becomes a member, so Talk lists the room and the room reads as theirs.
   */
  readonly link?: {
    readonly resolve?: 'available' | 'unavailable';
    readonly join?: 'accepted' | 'link_expired' | 'link_revoked' | 'room_full';
  };
}

export async function privateRoomFixture(
  page: Page,
  viewport: { width: number; height: number },
  options: PrivateRoomFixtureOptions,
) {
  await page.setViewportSize(viewport);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account, client: 'web', expiresAt: '2099-10-24T00:00:00.000Z' } }),
  );
  const calls: PrivateRoomCall[] = [];
  const maker = options.viewer === 'maker';
  const me = maker ? mira : ravi;
  const state = {
    exists: options.exists,
    name: 'Sunday gang',
    // The sheet's first look, as a room view carries it.
    look: {
      palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'ringed-planet' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'hourglass' },
    } as Record<string, unknown>,
    invitesOpen: true,
    deleted: false,
    /** When the reader's own link ends, once they made one in this fixture. */
    ownLinkEnds: undefined as string | undefined,
    otherLinks: 0,
  };
  const summary = () => ({
    roomId: privateRoomId,
    name: state.name,
    kind: 'private',
    description: 'A private room for friends.',
    joinRule: 'invite_only',
    status: 'open',
    identity: { kit: { version: 'station-kit.v1', ...state.look } },
  });
  const receipt = (body: Record<string, unknown>, operation: string) => ({
    version: 'rooms.v1',
    scope,
    commandId: body['commandId'],
    recordedAt: '2026-10-24T08:00:00.000Z',
    replayed: false,
    outcome: 'accepted',
    operation,
    roomId: privateRoomId,
  });
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body });
    const base = { version: 'rooms.v1', readId: body['readId'], scope };
    if (path === '/v1/rooms/list')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          items: state.exists ? [{ room: summary(), standing: 'member', notify: 'mentions', mentions: 0 }] : [],
        },
      });
    if (isInboxPath(path)) return route.fulfill({ json: emptyInbox(path, body, account.accountId) });
    if (path === '/v1/social/friends/page')
      return route.fulfill({
        json: {
          version: 'friend-pages.v2',
          requestId: body['requestId'],
          scope,
          filter: 'friends',
          snapshotRevision: 1,
          items: [asha, omar, ...(maker ? [ravi] : [mira])].map((peer) => ({
            state: 'friends',
            peer,
            pairRevision: 1,
            availability: { state: 'unknown' },
          })),
        },
      });
    if (path === '/v1/rooms/private/create') {
      state.exists = true;
      state.name = String(body['name']);
      state.look = body['look'] as Record<string, unknown>;
      return route.fulfill({ json: receipt(body, 'room.create-private') });
    }
    if (path === '/v1/rooms/invite') return route.fulfill({ json: receipt(body, 'room.invite') });
    if (path === '/v1/rooms/private/rename') {
      state.name = String(body['name']);
      return route.fulfill({ json: receipt(body, 'room.rename') });
    }
    if (path === '/v1/rooms/private/look') {
      state.look = body['look'] as Record<string, unknown>;
      return route.fulfill({ json: receipt(body, 'room.look') });
    }
    if (path === '/v1/rooms/private/invites-open') {
      state.invitesOpen = body['open'] === true;
      return route.fulfill({ json: { ...receipt(body, 'room.invites-open'), open: state.invitesOpen } });
    }
    if (path === '/v1/rooms/private/links/create') {
      state.ownLinkEnds = '2026-10-31T08:00:00.000Z';
      return route.fulfill({
        json: {
          acceptance: {
            ...receipt(body, 'room.link-create'),
            linkId,
            expiresAt: state.ownLinkEnds,
          },
          delivery: { status: 'available', token: privateRoomLinkToken },
        },
      });
    }
    if (path === '/v1/rooms/private/links/revoke') {
      state.ownLinkEnds = undefined;
      state.otherLinks = 0;
      return route.fulfill({ json: receipt(body, 'room.link-revoke') });
    }
    if (path === '/v1/rooms/private/delete') {
      state.exists = false;
      state.deleted = true;
      return route.fulfill({ json: receipt(body, 'room.delete') });
    }
    if (path === '/v1/rooms/links/resolve') {
      const shown = body['token'] === privateRoomLinkToken && options.link?.resolve !== 'unavailable';
      return route.fulfill({
        json: shown
          ? {
              ...base,
              status: 'available',
              name: state.name,
              identity: summary().identity,
              maker: mira,
              faces: [mira, asha, omar],
              memberCount: 3,
            }
          : { ...base, status: 'unavailable' },
      });
    }
    if (path === '/v1/rooms/links/join') {
      const answer = options.link?.join ?? 'accepted';
      if (answer !== 'accepted')
        return route.fulfill({
          json: { version: 'rooms.v1', scope, commandId: body['commandId'], outcome: 'refused', reason: answer },
        });
      // Joining makes the person a member: Talk lists the room and the room reads as theirs.
      state.exists = true;
      return route.fulfill({ json: { ...receipt(body, 'room.link-join'), joined: true } });
    }
    if (path === '/v1/rooms/read' && state.deleted) return route.fulfill({ json: { ...base, status: 'unavailable' } });
    if (path === '/v1/rooms/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'member',
          room: summary(),
          role: 'member',
          hasModerator: false,
          inhabitants: [],
          general: {
            discussionId: generalId,
            kind: 'general',
            title: 'General',
            pinned: false,
            lastActivityAt: '2026-10-24T08:00:00.000Z',
            replyCount: 0,
          },
          discussions: [],
          canPost: true,
          you: {
            aiLevel: 'off',
            notify: 'mentions',
            keepOut: false,
            noticeSeenAt: '2026-10-24T08:00:00.000Z',
            ...(maker ? { isMaker: true } : {}),
            ...(state.ownLinkEnds === undefined ? {} : { link: { expiresAt: state.ownLinkEnds } }),
          },
          here: { faces: [{ person: me, you: true }] },
          memberTotal: 3,
          maker: mira,
          invitesOpen: state.invitesOpen,
          ...(maker ? { activeLinks: (state.ownLinkEnds === undefined ? 0 : 1) + state.otherLinks } : {}),
          sky: { lit: 0, of: 7, state: 'forming', finished: 0 },
        },
      });
    if (path === '/v1/rooms/channels/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: privateRoomId,
          channels: [
            {
              discussionId: generalId,
              kind: 'general',
              title: 'General',
              isNew: false,
              lastActivityAt: '2026-10-24T08:00:00.000Z',
            },
          ],
          threads: { rows: [], total: 0 },
        },
      });
    if (path === '/v1/rooms/members/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: privateRoomId,
          here: [{ person: me, you: true }],
          notHere: (maker ? [ravi, asha] : [mira, asha]).map((member) => ({
            person: member,
            lastHere: { kind: 'last_night' },
          })),
          residents: [],
          memberCount: 3,
        },
      });
    if (path === '/v1/rooms/discussions/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          room: summary(),
          role: 'member',
          you: me,
          discussion: { discussionId: generalId, kind: 'general', title: 'General', pinned: false },
          canPost: true,
          inhabitants: [],
          latestMessageSequence: 0,
          messages: [],
          limit: body['limit'],
          history: { kind: 'end' },
          catchUpCursor: `krc1_${'A'.repeat(25)}0`,
        },
      });
    if (path === '/v1/rooms/discussions/changes')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          limit: body['limit'],
          requestCursor: body['cursor'],
          changes: [],
          continuation: { kind: 'caught_up', cursor: `krc1_${'A'.repeat(25)}0` },
        },
      });
    if (path === '/v1/rooms/discussions/mark-read')
      return route.fulfill({
        json: {
          version: 'rooms.v1',
          scope,
          roomId: privateRoomId,
          discussionId: body['discussionId'],
          readThroughSequence: body['throughSequence'],
        },
      });
    if (path === '/v1/rooms/presence')
      return route.fulfill({ json: { version: 'rooms.v1', scope, roomId: privateRoomId, state: body['state'] } });
    if (path === '/v1/privacy/recording/read')
      return route.fulfill({
        json: {
          version: 'recording-policy.v1',
          ...body,
          scope,
          revision: 0,
          policy: { on: true, generation: 1 },
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  return { calls, address: `/rooms/${privateRoomId}` };
}
