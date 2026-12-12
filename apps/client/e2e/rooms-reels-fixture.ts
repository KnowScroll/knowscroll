import type { Page } from '@playwright/test';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { id } from './encounter-fixture';

/**
 * A private room's # general with three Scrolls shared in it, over labelled HTTP fixtures (no backend), to drive "Make it a Reel" (Rooms
 * v6 5.7). The fixture keeps the server's rules in miniature: one ask in the queue at a time for the person (`personCap`), a Reel the
 * library already holds is posted at once, and a queued ask moves on only when the test says so (`advance`). Authored names, never
 * product data.
 */
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'reels@fixture.test' };
const scope = { accountId: account.accountId, privacyEpoch: 1 };
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(30 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const mira = person(0, 'Mira');
const ravi = person(1, 'Ravi');
const roomId = id(800);
const generalId = id(801);
const at = '2026-10-24T08:00:00.000Z';
const cursor = (n: number) => `krc1_${'A'.repeat(25)}${String(n)}`;

/** The Scrolls of the room, by the title their card shows. */
export const reelScrolls = {
  blackHole: { title: 'What Happens Inside a Black Hole', assetId: id(810), messageId: id(820), sequence: 1 },
  sun: { title: 'What the Sun Leaves Behind', assetId: id(811), messageId: id(821), sequence: 2 },
  tides: { title: 'Why the Tides Run Late', assetId: id(812), messageId: id(822), sequence: 3 },
} as const;
/** The Reel the queue makes of the first Scroll. */
export const madeReelId = id(830);
/** The Reel the library already held of the third Scroll. */
export const heldReelId = id(831);

type Stage = 'can_ask' | 'queued' | 'making' | 'ready';

export interface ReelsCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

export interface ReelsFixtureOptions {
  /** How many Reels this person may have in the queue before the server says "You've asked for…". */
  readonly personCap: number;
}

export async function reelsFixture(
  page: Page,
  viewport: { width: number; height: number },
  options: ReelsFixtureOptions,
) {
  await page.setViewportSize(viewport);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account, client: 'web', expiresAt: '2099-10-24T00:00:00.000Z' } }),
  );
  const calls: ReelsCall[] = [];
  /** How each Scroll's ask stands, by its message ID: `can_ask` until someone asks. */
  const stages = new Map<string, Stage>(Object.values(reelScrolls).map((scroll) => [scroll.messageId, 'can_ask']));
  const posted: (Record<string, unknown> & { sequence: number })[] = [];
  let asked = 0;
  const content = (assetId: string, title: string, kind: 'scroll' | 'reel') => ({
    status: 'available',
    target: { assetId, assetRevision: 1 },
    metadata: { kind, title, summary: '', language: 'en' },
  });
  const reelOf = (messageId: string) => {
    const stage = stages.get(messageId) ?? 'can_ask';
    if (stage === 'queued') return { state: 'queued', ahead: 1 };
    if (stage === 'making') return { state: 'making' };
    if (stage === 'ready') return { state: 'ready', reel: { assetId: madeReelId, assetRevision: 1 } };
    return { state: 'can_ask' };
  };
  const messages = () => [
    ...Object.values(reelScrolls).map((scroll) => ({
      messageId: scroll.messageId,
      sequence: scroll.sequence,
      status: 'available',
      author: mira,
      recordedAt: at,
      body: { kind: 'content', content: content(scroll.assetId, scroll.title, 'scroll') },
      reel: reelOf(scroll.messageId),
    })),
    ...posted,
  ];
  const postReelCard = (assetId: string, title: string) =>
    posted.push({
      messageId: id(900 + posted.length),
      sequence: 4 + posted.length,
      status: 'reel_card',
      recordedAt: at,
      card: { state: 'ready', reel: content(assetId, title, 'reel') },
      askedBy: ravi,
    });
  const summary = {
    roomId,
    name: 'Sunday gang',
    kind: 'private',
    description: 'A private room for friends.',
    joinRule: 'invite_only',
    status: 'open',
    identity: {
      kit: {
        version: 'station-kit.v1',
        palette: { ground: 'plum', accent: 'lilac', ink: 'cream' },
        emblem: { frame: 'circle', glyph: 'ringed-planet' },
        motif: 'constellation',
        motion: 'twinkle',
        cast: { explainer: 'star', skeptic: 'hourglass' },
      },
    },
  };
  const receipt = (body: Record<string, unknown>) => ({
    version: 'rooms.v1',
    scope,
    commandId: body['commandId'],
    recordedAt: at,
    replayed: false,
    outcome: 'accepted',
    operation: 'room.reel-request',
    roomId,
    discussionId: generalId,
    messageId: body['messageId'],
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
          items: [{ room: summary, standing: 'member', notify: 'mentions', mentions: 0 }],
        },
      });
    if (isInboxPath(path)) return route.fulfill({ json: emptyInbox(path, body, account.accountId) });
    if (path === '/v1/rooms/discussions/reel') {
      const messageId = String(body['messageId']);
      // The library already holds the Reel of the third Scroll: it is posted at once and nothing is counted.
      if (messageId === reelScrolls.tides.messageId) {
        postReelCard(heldReelId, 'A Reel of the tides');
        return route.fulfill({ json: { ...receipt(body), result: 'posted' } });
      }
      if (asked >= options.personCap)
        return route.fulfill({
          json: { ...receipt(body), result: 'refused', reason: 'person_limit', limit: options.personCap },
        });
      asked += 1;
      stages.set(messageId, 'queued');
      return route.fulfill({ json: { ...receipt(body), result: 'queued', ahead: 1 } });
    }
    if (path === '/v1/rooms/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'member',
          room: summary,
          role: 'member',
          hasModerator: false,
          inhabitants: [],
          general: {
            discussionId: generalId,
            kind: 'general',
            title: 'General',
            pinned: false,
            lastActivityAt: at,
            replyCount: 0,
          },
          discussions: [],
          canPost: true,
          you: { aiLevel: 'off', notify: 'mentions', keepOut: false, noticeSeenAt: at },
          here: { faces: [{ person: ravi, you: true }] },
          memberTotal: 2,
          maker: mira,
          invitesOpen: true,
          sky: { lit: 0, of: 7, state: 'forming', finished: 0 },
        },
      });
    if (path === '/v1/rooms/channels/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId,
          channels: [{ discussionId: generalId, kind: 'general', title: 'General', isNew: false, lastActivityAt: at }],
          threads: { rows: [], total: 0 },
        },
      });
    if (path === '/v1/rooms/members/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId,
          here: [{ person: ravi, you: true }],
          notHere: [{ person: mira, lastHere: { kind: 'last_night' } }],
          residents: [],
          memberCount: 2,
        },
      });
    if (path === '/v1/rooms/discussions/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          room: summary,
          role: 'member',
          you: ravi,
          discussion: { discussionId: generalId, kind: 'general', title: 'General', pinned: false },
          canPost: true,
          inhabitants: [],
          latestMessageSequence: messages().length,
          messages: messages(),
          limit: body['limit'],
          history: { kind: 'end' },
          catchUpCursor: cursor(messages().length),
        },
      });
    if (path === '/v1/rooms/discussions/changes') {
      // A card changing under its Scroll gives no message a new number; only a Reel card posted after the cursor comes this way.
      const seen = Number(/(\d+)$/u.exec(String(body['cursor']))?.[1] ?? messages().length);
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          limit: body['limit'],
          requestCursor: body['cursor'],
          changes: messages()
            .filter((message) => message.sequence > seen)
            .map((message) => ({ changeSequence: message.sequence, message })),
          continuation: { kind: 'caught_up', cursor: cursor(messages().length) },
        },
      });
    }
    if (path === '/v1/rooms/discussions/mark-read')
      return route.fulfill({
        json: {
          version: 'rooms.v1',
          scope,
          roomId,
          discussionId: body['discussionId'],
          readThroughSequence: body['throughSequence'],
        },
      });
    if (path === '/v1/rooms/presence')
      return route.fulfill({ json: { version: 'rooms.v1', scope, roomId, state: body['state'] } });
    if (path === '/v1/privacy/recording/read')
      return route.fulfill({
        json: { version: 'recording-policy.v1', ...body, scope, revision: 0, policy: { on: true, generation: 1 } },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  return {
    calls,
    address: `/rooms/${roomId}`,
    /**
     * The queue moves on (a turn of the worker's feed): what was queued is being made, and what was being made is done. The Reel's card
     * is posted into the channel, as a message the room reads on its next catch-up.
     */
    advance() {
      for (const [messageId, stage] of stages) {
        if (stage === 'queued') stages.set(messageId, 'making');
        else if (stage === 'making') {
          stages.set(messageId, 'ready');
          postReelCard(madeReelId, 'A Reel of the black hole');
        }
      }
    },
  };
}
