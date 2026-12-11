import type { Page } from '@playwright/test';
import { id } from './encounter-fixture';

/**
 * The sky (v3 R-5) over labelled HTTP fixtures, for two people at once. The `SkyWorld` is the one room both of them are in:
 * person A's room and person C's map read the same stars. Authored names and questions; never product data and never a
 * model's words.
 */
/** A question topic that an answer of Asha's was marked Useful in: the place a star's moment opens. */
export const answerTopicId = id(520);
const NAMES = ['The Lantern', 'The Kite', 'The Ferry'] as const;

/** The room as the fixture keeps it. Changing `stars` changes what every person's read says. */
export interface SkyWorld {
  /** Stars the room has earned in all, as the server counts them. */
  stars: number;
  /** Which name each person chose, by account (only the reader's own is ever sent back). */
  vote: number | undefined;
  /** The name the room settled on, once the vote closed. */
  named: string | undefined;
  /** What the reader has earned in the room (R3 E5) and what they chose to show beside their name. */
  readonly flair: {
    earned: readonly string[];
    coming: readonly { flair: string; have: number; of: number }[];
    choice: string | undefined;
  };
}

export const skyWorld = (stars: number): SkyWorld => ({
  stars,
  vote: undefined,
  named: undefined,
  flair: {
    earned: ['first_answer', 'launch_regular'],
    // A partway count is only for a mark made of the person's own acts (D-342); Good question shows once it is earned.
    coming: [{ flair: 'flaw_finder', have: 2, of: 3 }],
    choice: undefined,
  },
});

/** What shows beside the reader's name now, by the server's rule: hidden, a chosen mark that is earned, or the first earned. */
const shownFlair = (flair: SkyWorld['flair']) =>
  flair.choice === 'none'
    ? undefined
    : flair.choice === undefined
      ? flair.earned[0]
      : flair.earned.includes(flair.choice)
        ? flair.choice
        : undefined;

/**
 * The moment of the nth newest star, as the server reads it for this reader: an answer of Asha's (named, and it opens her question topic), a debate
 * with its title, and, as stars of the removed Today and Launch stay readable, a Spot the flaw and a Launch with how many played. Authored examples.
 */
function momentOf(index: number) {
  const day = `2026-10-${String(27 - index).padStart(2, '0')}`;
  switch (index % 4) {
    case 0:
      return { act: 'answer_useful', day, by: person(1, 'Asha'), opens: { discussionId: answerTopicId } };
    case 1:
      return { act: 'debate_closed', day, title: 'Is Pluto a planet?', opens: { discussionId: answerTopicId } };
    case 2:
      return { act: 'daily_solved', day };
    default:
      return { act: 'launch_finished', day, played: 5 };
  }
}

/** The sky as every read of the room carries it, worked out from the star count by the rule the server uses. */
export function skyOf(world: SkyWorld) {
  const finished = Math.floor(world.stars / 7);
  const lit = world.stars === 0 ? 0 : ((world.stars - 1) % 7) + 1;
  const full = lit === 7;
  return {
    lit,
    of: 7,
    state: !full ? 'forming' : world.named === undefined ? 'naming' : 'named',
    finished,
    ...(world.named === undefined ? {} : { constellationName: world.named }),
  };
}

const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(10 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const receipt = (body: Record<string, unknown>, scope: unknown, operation: string) => ({
  version: 'rooms.v1',
  scope,
  commandId: body['commandId'],
  recordedAt: new Date().toISOString(),
  replayed: false,
  outcome: 'accepted',
  operation,
});

/** The calls a person's screen made to the sky routes, so a test can see what was sent (and what was not). */
export interface SkyCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

/**
 * Answers the sky, the flair, the debate vote and the question topic a star opens, for one person. Register it after `roomFixture`: its
 * routes are matched first and everything else falls through to the room's own fixture.
 */
export async function skyRoutes(page: Page, world: SkyWorld, scope: { accountId: string; privacyEpoch: number }) {
  const calls: SkyCall[] = [];
  await page.route('**/v1/rooms/{sky,debates,flair}/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body });
    const base = { version: 'rooms.v1', readId: body['readId'], scope };
    if (path === '/v1/rooms/sky/read') {
      const naming = skyOf(world).state === 'naming';
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          sky: skyOf(world),
          starsPerDay: 3,
          stars: Array.from({ length: Math.min(world.stars, 28) }, (_, index) => ({
            ...momentOf(index),
            constellation: Math.floor((world.stars - 1 - index) / 7) + 1,
          })),
          ...(naming
            ? {
                naming: {
                  constellation: Math.floor(world.stars / 7),
                  candidates: NAMES,
                  closesAt: '2026-10-28T08:00:00.000Z',
                  ...(world.vote === undefined
                    ? {}
                    : { yourVote: world.vote, votes: NAMES.map((_, i) => (i === world.vote ? 1 : 0)) }),
                },
              }
            : {}),
        },
      });
    }
    if (path === '/v1/rooms/flair/read') {
      const shown = shownFlair(world.flair);
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          earned: world.flair.earned,
          coming: world.flair.coming,
          ...(world.flair.choice === undefined ? {} : { choice: world.flair.choice }),
          ...(shown === undefined ? {} : { shown }),
        },
      });
    }
    if (path === '/v1/rooms/flair/choose') {
      const flair = body['flair'] as string;
      world.flair.choice = flair === 'auto' ? undefined : flair;
      return route.fulfill({
        json: { ...receipt(body, scope, 'room.flair'), roomId: body['roomId'], flair },
      });
    }
    if (path === '/v1/rooms/sky/name') {
      world.vote = body['candidate'] as number;
      return route.fulfill({
        json: {
          ...receipt(body, scope, 'sky.name'),
          roomId: body['roomId'],
          constellation: body['constellation'],
          candidate: body['candidate'],
        },
      });
    }
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } });
  });
  // The question topic Asha's answer is in: one answer, marked by her flair and by the star it earned.
  await page.route('**/v1/rooms/discussions/read', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (body['discussionId'] !== answerTopicId) return route.fallback();
    const asha = person(1, 'Asha');
    return route.fulfill({
      json: {
        version: 'rooms.v1',
        readId: body['readId'],
        scope,
        status: 'ready',
        room: {
          roomId: body['roomId'],
          name: 'Space room',
          description: 'x',
          topic: { kind: 'system', id: 'astronomy', label: 'Astronomy' },
          joinRule: 'open',
          status: 'open',
        },
        role: 'member',
        you: person(0, 'Ravi'),
        discussion: {
          discussionId: answerTopicId,
          kind: 'topic',
          tag: 'question',
          title: 'Why is the night sky dark?',
          pinned: false,
        },
        canPost: true,
        inhabitants: [],
        latestMessageSequence: 1,
        messages: [
          {
            messageId: id(700),
            sequence: 1,
            status: 'available',
            author: asha,
            recordedAt: new Date().toISOString(),
            body: {
              kind: 'text',
              text: 'Because the universe has a beginning, so the light from far stars has not arrived yet.',
            },
            // What the room draws beside Asha's name, and under her answer once someone found it useful (R3 E5, F4).
            flair: 'first_answer',
            star: { place: 6 },
          },
        ],
        limit: body['limit'],
        history: { kind: 'end' },
        catchUpCursor: `krc1_${'A'.repeat(25)}1`,
      },
    });
  });
  return { calls };
}
