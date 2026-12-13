import type { Page } from '@playwright/test';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { id } from './encounter-fixture';

/**
 * Matching (Rooms v6, PR 7) over labelled HTTP fixtures (no backend): Talk with no room, the person's opt-in, one invitation to an
 * engine room (Black Hole Hours, five readers, two said yes) and the room once the person is in it: its # general, its people and
 * its two residents. Authored names, never product data. An invitation carries only what the room says of itself: nothing here
 * names a planet's key beyond the room's own topic, a reading, a star or a reason.
 */
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'matching@fixture.test' };
const scope = { accountId: account.accountId, privacyEpoch: 1 };
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(30 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const mira = person(0, 'Mira');
const lena = person(1, 'Lena');
const omar = person(2, 'Omar');
const kenji = person(3, 'Kenji');

/** The room the invitation is for. */
export const matchedRoomId = id(800);
const generalId = id(801);
const inviteId = id(802);

const kit = {
  version: 'station-kit.v1',
  palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
  emblem: { frame: 'circle', glyph: 'ringed-planet' },
  motif: 'constellation',
  motion: 'twinkle',
  cast: { explainer: 'star', skeptic: 'hourglass' },
};
const residents = [
  {
    residentId: 'r1',
    role: 'explainer',
    colour: 'sun',
    name: 'Vega',
    label: 'AI · Explainer',
    blurb: 'Explains, with finds from the library',
  },
  {
    residentId: 'r2',
    role: 'skeptic',
    colour: 'lilac',
    name: 'Rook',
    label: 'AI · Skeptic',
    blurb: 'Pushes back when a claim goes too far',
  },
];
const summary = {
  roomId: matchedRoomId,
  name: 'Black Hole Hours',
  kind: 'engine',
  description: 'For five people who keep reading about black holes and how stars die. You don’t know each other yet.',
  topic: { kind: 'planet', id: 'black-holes', label: 'Black holes' },
  joinRule: 'invite_only',
  status: 'open',
  identity: { kit },
};

export interface MatchingCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

export interface MatchingFixtureOptions {
  /** Matching is on from the start (an invitation is waiting); otherwise the person turns it on from Talk. */
  readonly enabled: boolean;
}

export async function matchingFixture(
  page: Page,
  viewport: { width: number; height: number },
  options: MatchingFixtureOptions,
) {
  await page.setViewportSize(viewport);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account, client: 'web', expiresAt: '2099-10-24T00:00:00.000Z' } }),
  );
  const calls: MatchingCall[] = [];
  const state = {
    enabled: options.enabled,
    notifyOnMatch: true,
    answer: undefined as 'yes' | 'no' | undefined,
    joined: false,
  };
  const optIn = () => ({
    version: 'matchmaker.v1',
    scope,
    enabled: state.enabled,
    notifyOnMatch: state.notifyOnMatch,
    profileClaimed: true,
  });
  const invite = () => ({
    inviteId,
    roomId: matchedRoomId,
    sentAt: '2026-12-10T21:00:00.000Z',
    expiresAt: '2026-12-13T21:00:00.000Z',
    room: {
      name: summary.name,
      description: summary.description,
      look: kit,
      topic: { kind: 'planet', id: 'black-holes', title: 'Black holes' },
      open: false,
      full: false,
      closedToYou: false,
      readers: 5,
      yes: 2,
      yesPeople: [lena, omar],
      residents,
    },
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
          items: state.joined ? [{ room: summary, standing: 'member', notify: 'mentions', mentions: 0 }] : [],
        },
      });
    // The shared fixture's matching answers are not this person's: the switches and the invitation below are.
    if (isInboxPath(path) && !path.startsWith('/v1/matchmaker/'))
      return route.fulfill({ json: emptyInbox(path, body, account.accountId) });
    if (path === '/v1/matchmaker/opt-in/read') return route.fulfill({ json: optIn() });
    if (path === '/v1/matchmaker/opt-in') {
      if (typeof body['enabled'] === 'boolean') state.enabled = body['enabled'];
      if (typeof body['notifyOnMatch'] === 'boolean') state.notifyOnMatch = body['notifyOnMatch'];
      return route.fulfill({ json: optIn() });
    }
    if (path === '/v1/matchmaker/invites/read')
      return route.fulfill({
        json: {
          version: 'matchmaker.v1',
          scope,
          invites: state.enabled && state.answer === undefined ? [invite()] : [],
        },
      });
    if (path === '/v1/matchmaker/invites/answer') {
      state.answer = body['answer'] === 'yes' ? 'yes' : 'no';
      state.joined = state.answer === 'yes';
      return route.fulfill({
        json: {
          version: 'matchmaker.v1',
          scope,
          inviteId,
          answer: state.answer,
          joined: state.joined,
          ...(state.joined ? { roomId: matchedRoomId } : {}),
        },
      });
    }
    if (path === '/v1/rooms/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'member',
          room: summary,
          role: 'member',
          hasModerator: false,
          inhabitants: residents,
          general: {
            discussionId: generalId,
            kind: 'general',
            title: 'General',
            pinned: false,
            lastActivityAt: '2026-12-12T08:00:00.000Z',
            replyCount: 0,
          },
          discussions: [],
          canPost: true,
          you: {
            aiLevel: 'lively',
            notify: 'mentions',
            keepOut: false,
            noticeSeenAt: '2026-12-12T08:00:00.000Z',
          },
          here: { faces: [{ person: mira, you: true }] },
          memberTotal: 3,
          madeFor: 5,
          limits: {
            asked: { perPersonPerHour: 10, perRoomPerDay: 80 },
            unprompted: {
              humanMessagesPerTurn: 3,
              perHour: 8,
              turnsPerMessage: 0.34,
              turnsPerPersonHour: 2,
              explainerPerHour: 4,
              skepticPerHour: 3,
            },
            feed: { postsPerDay: 3, restHours: 6, memberPostsPerDay: 3 },
          },
          sky: { lit: 0, of: 7, state: 'forming', finished: 0 },
        },
      });
    if (path === '/v1/rooms/channels/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: matchedRoomId,
          channels: [
            {
              discussionId: generalId,
              kind: 'general',
              title: 'General',
              isNew: false,
              lastActivityAt: '2026-12-12T08:00:00.000Z',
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
          roomId: matchedRoomId,
          here: [{ person: mira, you: true, joinedAt: '2026-12-12T08:00:00.000Z' }],
          notHere: [lena, omar, kenji].map((member) => ({
            person: member,
            joinedAt: '2026-12-12T08:00:00.000Z',
          })),
          residents,
          memberCount: 4,
        },
      });
    if (path === '/v1/rooms/discussions/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          room: summary,
          role: 'member',
          you: mira,
          discussion: { discussionId: generalId, kind: 'general', title: 'General', pinned: false },
          canPost: true,
          inhabitants: residents,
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
          roomId: matchedRoomId,
          discussionId: body['discussionId'],
          readThroughSequence: body['throughSequence'],
        },
      });
    if (path === '/v1/rooms/presence')
      return route.fulfill({ json: { version: 'rooms.v1', scope, roomId: matchedRoomId, state: body['state'] } });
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
  return { calls };
}
