import type { Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { FACES } from './rooms-fixture';
import { pairConversation, pairWorld, servePair } from './talk-pair-fixture';

/**
 * Talk's list with something of every kind, over labelled HTTP fixtures (no backend): two threads, three people, three
 * rooms, and on request one thread invitation and one matched room. Authored names, never product data. Asha is signed
 * in; the chat with Ravi is the pair fixture's own, so it can be opened.
 */
const scope = { accountId: id(1), privacyEpoch: 1 };
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${displayName.split(' ')[0]!.toLowerCase()}`,
  displayName,
});
const asha = person(10, 'Asha fixture');
const ravi = person(11, 'Ravi fixture');
const meera = person(12, 'Meera fixture');
const kenji = person(13, 'Kenji fixture');

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const DAY = 24 * 60;
const work = (n: number, kind: 'reel' | 'scroll', title: string) => ({
  status: 'available',
  target: { assetId: id(n), assetRevision: 1 },
  metadata: { kind, title, summary: '', language: 'en' },
});

interface Line {
  readonly by: typeof asha;
  readonly words: string;
  readonly at: string;
  readonly unread: boolean;
  /** Its place in its chat: a line that is said later has a higher one. */
  readonly sequence?: number;
}
const FIRST = 20;

interface TalkList {
  /** Kenji's invitation to a thread stands above the list. */
  readonly invitedBy?: boolean;
  /** A room the person was matched into stands above the list. */
  readonly matched?: boolean;
  readonly reads?: 'answered' | 'held' | 'failed';
}

/** Answers what Talk's list reads, and only that: another fixture answers the rest of the app. */
export async function serveTalkList(
  page: Page,
  { invitedBy = false, matched = false, reads = 'answered' }: TalkList = {},
  world = pairWorld(),
) {
  world.say('ravi', 'Did you see the second part?', { minutesAgo: 20 });
  const state = {
    /** `held`: the reads of Talk's list get no answer until this is `answered`. */
    reads,
    people: [
      { peer: ravi, line: { by: ravi, words: 'Did you see the second part?', at: minutesAgo(20), unread: true } },
      {
        peer: kenji,
        line: { by: kenji, words: 'Saving it for the train tomorrow', at: minutesAgo(DAY), unread: false },
      },
      { peer: meera, line: { by: asha, words: 'see you in the thread', at: minutesAgo(3 * DAY), unread: false } },
    ] as { readonly peer: typeof asha; line: Line }[],
  };
  const message = (line: Line, sequence: number) => ({
    messageId: id(600 + sequence),
    sequence,
    status: 'available',
    author: line.by,
    recordedAt: line.at,
    body: { kind: 'text', text: line.words },
  });
  const summary = ({ sequence = FIRST, ...line }: Line) => ({
    latestMessageSequence: sequence,
    own: { readThroughSequence: line.unread ? sequence - 1 : sequence, muted: false },
    lastMessage: message(line, sequence),
  });
  const thread = (n: number, patch: Record<string, unknown>) => ({
    thread: { threadId: id(400 + n), membershipId: id(420 + n), membershipRevision: 1 },
    state: 'joined',
    ownPersonId: asha.personId,
    ...patch,
  });
  const room = (n: number, name: string, kind: 'engine' | 'private', face: keyof typeof FACES) => ({
    roomId: id(500 + n),
    name,
    kind,
    description: 'CI: for people who keep looking up.',
    topic: { kind: 'system', id: 'astronomy', label: 'Astronomy' },
    status: 'open',
    identity: FACES[face],
  });
  const answers: Record<string, () => unknown> = {
    '/v1/social/conversations/inbox': () => ({
      version: 'direct-conversation.v1',
      items: state.people.map(({ peer, line }, n) => ({
        conversation:
          peer === ravi
            ? pairConversation('asha')
            : { conversationId: id(440 + n), membershipId: id(460 + n), membershipRevision: 1 },
        peer,
        ...summary(line),
      })),
      continuation: { kind: 'end' },
    }),
    '/v1/social/threads/inbox': () => ({
      version: 'content-thread.v1',
      items: [
        ...(invitedBy
          ? [
              thread(3, {
                name: 'CI the story of stars',
                root: work(333, 'reel', 'CI how stars begin'),
                series: { part: 1, total: 7 },
                state: 'invited',
                people: [kenji],
                latestMessageSequence: 0,
                own: { readThroughSequence: 0, muted: false },
                lastActivityAt: minutesAgo(30),
              }),
            ]
          : []),
        thread(1, {
          name: 'CI Moon and tides',
          root: work(331, 'reel', 'CI why the Moon makes tides'),
          series: { part: 2, total: 3 },
          people: [ravi, meera],
          lastActivityAt: minutesAgo(8),
          ...summary({ by: meera, words: 'I’ll catch up on Part 3 tonight', at: minutesAgo(8), unread: true }),
        }),
        thread(2, {
          root: work(332, 'scroll', 'CI a star in balance'),
          people: [kenji],
          lastActivityAt: minutesAgo(4 * DAY),
          ...summary({ by: asha, words: 'we should read this one together', at: minutesAgo(4 * DAY), unread: false }),
        }),
      ],
    }),
    '/v1/rooms/list': () => ({
      version: 'rooms.v1',
      items: [
        {
          room: room(1, 'CI the telescope club', 'private', 'space'),
          standing: 'member',
          notify: 'mentions',
          mentions: 3,
        },
        { room: room(2, 'CI Earth in motion', 'engine', 'history'), standing: 'member', notify: 'all', unread: 4 },
        { room: room(3, 'CI tidewatchers', 'engine', 'thin'), standing: 'member', notify: 'off' },
      ],
    }),
    '/v1/matchmaker/invites/read': () => ({
      version: 'matchmaker.v1',
      scope,
      invites: matched
        ? [
            {
              inviteId: id(480),
              roomId: id(481),
              sentAt: minutesAgo(60),
              expiresAt: minutesAgo(-3 * DAY),
              room: {
                name: 'CI pattern lanterns',
                description: 'CI: a warm corner for how machines learn patterns from data.',
                look: FACES.space.kit,
                topic: { kind: 'planet', id: 'machine-learning', title: 'Machine learning' },
                open: false,
                full: false,
                closedToYou: false,
                readers: 4,
                yes: 1,
                yesPeople: [meera],
                residents: [
                  {
                    residentId: 'r1',
                    role: 'explainer',
                    colour: 'sun',
                    name: 'Tala',
                    label: 'AI · Explainer',
                    blurb: 'Explains, with finds from the library',
                  },
                  {
                    residentId: 'r2',
                    role: 'skeptic',
                    colour: 'lilac',
                    name: 'Orin',
                    label: 'AI · Skeptic',
                    blurb: 'Pushes back when a claim goes too far',
                  },
                ],
              },
            },
          ]
        : [],
    }),
  };
  await page.route(
    (url) => url.pathname in answers,
    async (route) => {
      if (state.reads === 'failed') return route.fulfill({ status: 503, json: {} });
      while (state.reads === 'held') await new Promise((later) => setTimeout(later, 50));
      const path = new URL(route.request().url()).pathname;
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      const answer = answers[path]!() as Record<string, unknown>;
      return route.fulfill({
        json:
          path === '/v1/matchmaker/invites/read'
            ? answer
            : {
                scope,
                readId: body['readId'],
                status: 'ready',
                ...(body['limit'] === undefined ? {} : { limit: body['limit'], viewRevision: 1 }),
                ...answer,
              },
      });
    },
  );
  return {
    world,
    /** Lets the held or failing reads through from now on. */
    answer: () => {
      state.reads = 'answered';
    },
    /** Somebody writes: their row has a new line, is unread and is the newest. Ravi's words are in his chat too. */
    says: (who: 'ravi' | 'meera' | 'kenji', words: string) => {
      const peer = { ravi, meera, kenji }[who];
      const row = state.people.find((one) => one.peer === peer)!;
      const sequence = (row.line.sequence ?? FIRST) + 1;
      row.line = { by: peer, words, at: new Date().toISOString(), unread: true, sequence };
      if (who === 'ravi') world.say('ravi', words);
    },
  };
}

/** The whole of Talk for Asha, opened at its list or at another address. */
export async function openTalkList(
  page: Page,
  viewport: { width: number; height: number },
  { address = '/conversations', ...list }: TalkList & { readonly address?: string } = {},
) {
  const world = pairWorld();
  await servePair(page, world, 'asha', viewport);
  const talk = await serveTalkList(page, list, world);
  await page.goto(address);
  return talk;
}
