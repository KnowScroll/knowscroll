import { expect, type Locator, type Page } from '@playwright/test';
import { ROOM_NOT_COVERED_LINE, type RoomIdentity, type RoomYou } from '@knowscroll/contracts';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { id } from './encounter-fixture';

/**
 * One room, seen by a member, over labelled HTTP fixtures (no backend): the room's band with who has it open, General
 * with a few messages, and the answers to the member's own settings and presence. Authored names, never product data.
 */
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'room@fixture.test' };
const scope = { accountId: account.accountId, privacyEpoch: 1 };
const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(10 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
const ravi = person(0, 'Ravi');
const asha = person(1, 'Asha');
const kenji = person(2, 'Kenji');
const omar = person(4, 'Omar');
export const room = {
  roomId: id(500),
  name: 'Space room',
  description: 'Stars, planets, black holes and how we know any of it.',
  topic: { kind: 'system' as const, id: 'astronomy', label: 'Astronomy' },
  kind: 'library' as const,
  joinRule: 'open' as const,
  status: 'open' as const,
};
export const generalId = id(501);

/** Labelled fixture faces (D-170), authored like R3 D's Space and History rooms; never provider output. */
export const FACES = {
  space: {
    kit: {
      version: 'station-kit.v1',
      palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
      emblem: { frame: 'circle', glyph: 'ringed-planet' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'star', skeptic: 'atom' },
    },
  },
  history: {
    kit: {
      version: 'station-kit.v1',
      palette: { ground: 'paper', accent: 'rust', ink: 'soot' },
      emblem: { frame: 'arch', glyph: 'hourglass' },
      motif: 'waves',
      motion: 'pan',
      cast: { explainer: 'book', skeptic: 'gear' },
    },
  },
  /** The thinnest legal kit: ink on ground at 4.54:1 (the rule is 4.5:1), for a check that nothing drawn over the ground lowers it. */
  thin: {
    kit: {
      version: 'station-kit.v1',
      palette: { ground: 'midnight', accent: 'sun', ink: 'coral' },
      emblem: { frame: 'shield', glyph: 'flame' },
      motif: 'constellation',
      motion: 'twinkle',
      cast: { explainer: 'flame', skeptic: 'atom' },
    },
  },
} as const satisfies Record<string, RoomIdentity>;
const inhabitants = [
  {
    residentId: 'r1',
    role: 'explainer' as const,
    colour: 'sun' as const,
    name: 'Nova',
    label: 'AI · Explainer',
    blurb: 'Answers when asked',
  },
  {
    residentId: 'r2',
    role: 'skeptic' as const,
    colour: 'lilac' as const,
    name: 'Halley',
    label: 'AI · Skeptic',
    blurb: 'Pushes back on claims',
  },
];
const cursor = (n: number) => `krc1_${'A'.repeat(25)}${String(n)}`;
const text = (sequence: number, author: typeof asha, value: string, minutesAgo: number) => ({
  messageId: id(600 + sequence),
  sequence,
  status: 'available' as const,
  author,
  recordedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  body: { kind: 'text' as const, text: value },
});

export interface RoomFixtureOptions {
  /** How many people have the room open besides the reader: 0 and 1 give faces only, 2 and more a number. */
  readonly others: 0 | 1 | 2 | 3;
  /**
   * How many more members the room has who are not here now, each seen in the room before (so the people panel's "Not here now"
   * lists them with a coarse "last here"). Asha and Kenji are there already while they are not among `others`. Default 0.
   */
  readonly absent?: 0 | 1 | 2;
  /** Minutes since the last message; a long time makes the room quiet. */
  readonly lastMessageMinutesAgo: number;
  /** Whether the AI notice was already read. */
  readonly noticeSeen: boolean;
  /**
   * A resident (Nova) answered a question on its own, as this reader's AI level shows it: in full (`lively`), folded
   * to one line (`quieter`) or as a marker with no words (`off`). Omitted means no resident has spoken.
   */
  readonly resident?: 'lively' | 'quieter' | 'off';
  /**
   * R-3: what the room has beyond a plain conversation. `asked`: Halley answered a challenge Asha made (an AI message that
   * says who asked what); `topics`: the room has topics and a card for one in General; `welcome`: a newcomer's template
   * welcome (needs `noticeSeen: false`); `away`: this member's "while you were away".
   */
  readonly asked?: boolean;
  /** Halley's answer was the fixed "library does not cover that" line (D-301). */
  readonly gap?: boolean;
  readonly topics?: boolean;
  readonly welcome?: boolean;
  readonly away?: 'preparing' | 'ready' | 'folded';
  /** R-4: the room's face. Default: the Space room's. `none` is a server that sends no face. */
  readonly face?: keyof typeof FACES | 'none';
  /** R-5: the room's sky as every read of the room carries it; a function so a later read can say more. Default: no stars. */
  readonly sky?: () => Record<string, unknown>;
  /** R-5: the person's recording is paused (D-083), as a reader's own setting says it. */
  readonly recordingPaused?: boolean;
  /**
   * Rooms v6: the Feed's row in the channel list (its newest post, whether it is new and who posted last), read afresh each time.
   * Absent leaves the Feed out of the list, as a room with no find and no post has it.
   */
  readonly feed?: () => Record<string, unknown> | undefined;
  /** Rooms v6: the discussions that start with a red dot, until a mark of the reader's clears them. */
  readonly newDiscussions?: readonly string[];
  /** Rooms v6: the live Watch together session as the channel list names it, read afresh each time; absent says there is none. */
  readonly watchRow?: () => { readonly sessionId: string; readonly title: string } | undefined;
  /** R-10: the room view's word for Watch together (ready or live), read afresh each time; absent says nothing. */
  readonly watch?: () => Record<string, unknown> | undefined;
  /** R-7: the member view's questions, read afresh each time; absent says nothing. */
  readonly questions?: () => Record<string, unknown> | undefined;
  /** Rooms v6 notices: the reader's own setting for the room at the start. Default: mentions only. */
  readonly notify?: RoomYou['notify'];
  /**
   * Rooms v6 residents: Nova and Halley held a scene after a quiet spell, three lines ending in a question that asks the reader in by
   * name. Needs `lastMessageMinutesAgo` of 10 or more, so the scene is after the last person's message.
   */
  readonly scene?: boolean;
}

/** Every request the fixture answered, in order, so a test can see what the screen asked for. */
export interface RoomCall {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

/** One room, seen by a member, as a page of its own: the viewport, the session and every room read and command. */
export async function roomFixture(
  page: Page,
  viewport: { width: number; height: number },
  options: RoomFixtureOptions,
) {
  await page.setViewportSize(viewport);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account, client: 'web', expiresAt: '2099-10-24T00:00:00.000Z' } }),
  );
  return serveRoom(page, options);
}

/** Where a room's routes stand inside another fixture's world (the Universe, where a station opens a room). */
export interface ServeRoomPlacement {
  /** The room's id and name, when the room is not the fixture's own Space room. */
  readonly room?: { readonly roomId: string; readonly name: string };
  /** A path that is the other fixture's to answer: the routes pass it on to whatever was registered before them. */
  readonly passThrough?: (path: string) => boolean;
}

/**
 * Answers the room's reads and commands (`/v1/**`) for one member: the room, its channel list and people, General, the Feed's row, the
 * settings and presence. Register it after any fixture whose routes it should sit in front of; a `passThrough` path is left to those.
 */
export async function serveRoom(page: Page, options: RoomFixtureOptions, placement: ServeRoomPlacement = {}) {
  const theRoom = { ...room, ...placement.room };
  const face = options.face ?? 'space';
  const faced = { ...theRoom, ...(face === 'none' ? {} : { identity: FACES[face] }) };
  const calls: RoomCall[] = [];
  const others = [asha, kenji, person(3, 'Lena')].slice(0, options.others);
  const absentMembers = [person(4, 'Mira'), person(5, 'Joon')].slice(0, options.absent ?? 0);
  const faces = [{ person: ravi, you: true }, ...others.map((other) => ({ person: other, you: false }))];
  const spoken = [
    text(1, asha, 'Wait, is dark matter just black holes we can’t see?', options.lastMessageMinutesAgo + 6),
    text(2, kenji, 'Lensing says it’s spread out, not clumped.', options.lastMessageMinutesAgo + 3),
    text(3, asha, 'Huh. Then what is it?', options.lastMessageMinutesAgo),
  ];
  // A resident that answered the last question on its own, as this reader's AI level receives it (R-2).
  const resident =
    options.resident === undefined
      ? []
      : options.resident === 'off'
        ? [{ messageId: id(604), sequence: 4, status: 'muted' as const }]
        : [
            {
              messageId: id(604),
              sequence: 4,
              status: 'available' as const,
              author: {
                kind: 'ai' as const,
                residentId: 'r1',
                role: 'explainer' as const,
                colour: 'sun' as const,
                name: 'Nova',
                label: 'AI · Explainer',
              },
              recordedAt: new Date(Date.now() - Math.max(options.lastMessageMinutesAgo - 4, 0) * 60_000).toISOString(),
              body: {
                kind: 'text' as const,
                text: 'Lensing maps show the missing mass spread out like a halo around a galaxy, not packed into dark stars.',
              },
              suggestion: 'explanation' as const,
              trigger: 'unanswered_question' as const,
              ...(options.resident === 'quieter' ? { folded: true as const } : {}),
            },
          ];
  // R-3: Halley answered a challenge Asha made of Kenji's message.
  const asked = options.asked
    ? [
        {
          messageId: id(605),
          sequence: 5,
          status: 'available' as const,
          author: {
            kind: 'ai' as const,
            residentId: 'r2',
            role: 'skeptic' as const,
            colour: 'lilac' as const,
            name: 'Halley',
            label: 'AI · Skeptic',
          },
          recordedAt: new Date(Date.now() - Math.max(options.lastMessageMinutesAgo - 5, 0) * 60_000).toISOString(),
          body: {
            kind: 'text' as const,
            text: 'That holds for lensing. One gap: very small primordial black holes are harder to rule out.',
          },
          suggestion: 'assumption' as const,
          ask: { kind: 'challenge' as const, by: asha, about: id(602) },
        },
      ]
    : [];
  const gap = options.gap
    ? [
        {
          messageId: id(607),
          sequence: 5,
          status: 'available' as const,
          author: {
            kind: 'ai' as const,
            residentId: 'r2',
            role: 'skeptic' as const,
            colour: 'lilac' as const,
            name: 'Halley',
            label: 'AI · Skeptic',
          },
          recordedAt: new Date(Date.now() - Math.max(options.lastMessageMinutesAgo - 5, 0) * 60_000).toISOString(),
          body: { kind: 'text' as const, text: ROOM_NOT_COVERED_LINE },
          suggestion: 'explanation' as const,
        },
      ]
    : [];
  // R-3: the card the topic leaves where it began.
  const topicCard = options.topics
    ? [
        {
          messageId: id(606),
          sequence: 6,
          status: 'available' as const,
          author: kenji,
          recordedAt: new Date(Date.now() - Math.max(options.lastMessageMinutesAgo - 6, 0) * 60_000).toISOString(),
          body: {
            kind: 'topic' as const,
            topic: {
              discussionId: id(503),
              title: 'Could we ever detect dark matter directly?',
              tag: 'question' as const,
            },
          },
        },
      ]
    : [];
  const lastSpokenAt = spoken.at(-1)!.recordedAt;
  // Rooms v6: a scene of three lines. The last asks the reader in, and the server has stored that mention and tinted the line.
  const sceneLine = (sequence: number, who: (typeof inhabitants)[number], minutesAfter: number, words: string) => ({
    messageId: id(620 + sequence),
    sequence,
    status: 'available' as const,
    author: {
      kind: 'ai' as const,
      residentId: who.residentId,
      role: who.role,
      colour: who.colour,
      name: who.name,
      label: who.label,
    },
    recordedAt: new Date(Date.parse(lastSpokenAt) + minutesAfter * 60_000).toISOString(),
    body: { kind: 'text' as const, text: words },
    suggestion: 'conversation' as const,
    trigger: 'scene' as const,
  });
  const scene = options.scene
    ? [
        sceneLine(
          10,
          inhabitants[0]!,
          6,
          'Found this in the library: lensing maps show the missing mass spread in a halo.',
        ),
        sceneLine(11, inhabitants[1]!, 7, 'A halo, yes. Whether it is made of anything we know is the open part.'),
        {
          ...sceneLine(
            12,
            inhabitants[1]!,
            8,
            '@ci.ravi you read How Stars Age. Does Part 2 say what dark matter does to a galaxy?',
          ),
          mentions: [{ kind: 'person' as const, person: ravi, start: 0, length: 8 }],
          mentionsYou: true as const,
        },
      ]
    : [];
  const messages = [...spoken, ...resident, ...asked, ...gap, ...topicCard, ...scene];
  // The reader's own reactions, by message, as a read of the discussion carries them.
  const reactions = new Map<string, { kind: string; mine: boolean; people: (typeof ravi)[] }[]>();
  const lastAt = spoken.at(-1)!.recordedAt;
  const topics = [
    {
      discussionId: id(502),
      kind: 'topic' as const,
      title: 'Dark matter or modified gravity?',
      tag: 'debate' as const,
      pinned: true,
      lastActivityAt: '2026-10-24T07:00:00.000Z',
      replyCount: 8,
      lastReplyBy: { name: 'Halley', ai: true },
      startedBy: asha,
      usefulCount: 9,
      answered: true,
    },
    {
      discussionId: id(503),
      kind: 'topic' as const,
      title: 'Could we ever detect dark matter directly?',
      tag: 'question' as const,
      pinned: false,
      lastActivityAt: '2026-10-24T06:00:00.000Z',
      replyCount: 7,
      lastReplyBy: { name: 'Kenji', ai: false },
      startedBy: kenji,
      usefulCount: 4,
      answered: true,
    },
    {
      discussionId: id(504),
      kind: 'topic' as const,
      title: 'Is Pluto a planet again?',
      tag: 'explainer' as const,
      pinned: false,
      lastActivityAt: '2026-10-24T05:00:00.000Z',
      replyCount: 0,
      startedBy: ravi,
      usefulCount: 0,
      answered: false,
    },
  ];
  const summaries = topics.map(({ usefulCount: _useful, answered: _answered, ...summary }) => summary);
  // What the room read lists as discussions, and the channel list built from the same rows.
  const listed = options.topics ? summaries : [summaries[0]!];
  const unseen = new Set(options.newDiscussions ?? []);
  const channelRow = (topic: (typeof summaries)[number]) => ({
    discussionId: topic.discussionId,
    kind: topic.pinned
      ? ('pinned' as const)
      : topic.tag === 'question' || topic.tag === 'debate'
        ? topic.tag
        : ('topic' as const),
    title: topic.title,
    isNew: unseen.has(topic.discussionId),
    lastActivityAt: topic.lastActivityAt,
    replyCount: topic.replyCount,
    ...(topic.lastReplyBy === undefined ? {} : { lastReplyBy: topic.lastReplyBy }),
  });
  const state: { you: RoomYou; away: boolean } = {
    away: options.away !== undefined,
    you: {
      aiLevel: 'lively',
      notify: options.notify ?? 'mentions',
      keepOut: false,
      ...(options.noticeSeen ? { noticeSeenAt: '2026-10-24T08:00:00.000Z' } : {}),
    },
  };
  // Rooms v6: the one notice another person's mention records, once the test says it arrived; reading the room marks it read.
  const mention: { arrived: boolean; readAt?: string } = { arrived: false };
  const unreadMention = () => mention.arrived && mention.readAt === undefined && state.you.notify !== 'off';
  const mentionNotice = () => ({
    noticeId: id(900),
    kind: 'mention' as const,
    room: { roomId: room.roomId, name: room.name },
    discussionId: generalId,
    messageSequence: 7,
    actor: omar,
    preview: '@Ravi did Part 2 say how big the ring would look?',
    createdAt: '2026-10-24T08:00:00.000Z',
    ...(mention.readAt === undefined ? {} : { readAt: mention.readAt }),
  });
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (placement.passThrough?.(path) === true) return route.fallback();
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body });
    const base = { version: 'rooms.v1', readId: body['readId'], scope };
    if (path === '/v1/notices/read')
      return route.fulfill({
        json: {
          version: 'notices.v1',
          readId: body['readId'],
          scope,
          items: mention.arrived && state.you.notify !== 'off' ? [mentionNotice()] : [],
        },
      });
    if (path === '/v1/notices/mark-read') {
      const marked = unreadMention() ? 1 : 0;
      if (marked === 1) mention.readAt = '2026-10-24T08:05:00.000Z';
      return route.fulfill({ json: { version: 'notices.v1', scope, marked } });
    }
    if (isInboxPath(path) && path !== '/v1/rooms/list')
      return route.fulfill({ json: emptyInbox(path, body, account.accountId) });
    if (path === '/v1/rooms/list')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          items: [
            {
              room: faced,
              standing: 'member',
              notify: state.you.notify,
              ...(state.you.notify === 'off' ? {} : { mentions: unreadMention() ? 1 : 0 }),
            },
          ],
        },
      });
    if (path === '/v1/rooms/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'member',
          room: faced,
          role: 'member',
          guidelines: 'Say where an idea came from. Be kind to newcomers.',
          hasModerator: true,
          inhabitants,
          general: {
            discussionId: generalId,
            kind: 'general',
            title: 'General',
            pinned: false,
            lastActivityAt: lastAt,
            replyCount: 0,
          },
          discussions: options.topics
            ? summaries
            : [
                {
                  discussionId: id(502),
                  kind: 'topic',
                  title: 'Dark matter or modified gravity?',
                  pinned: true,
                  lastActivityAt: '2026-10-24T07:00:00.000Z',
                  replyCount: 0,
                  startedBy: asha,
                },
              ],
          canPost: true,
          you: state.you,
          here: { faces, ...(faces.length >= 3 ? { count: faces.length } : {}) },
          memberTotal: 24,
          sky: options.sky?.() ?? { lit: 0, of: 7, state: 'forming', finished: 0 },
          ...(options.watch?.() === undefined ? {} : { watch: options.watch() }),
          ...(options.questions?.() === undefined ? {} : { questions: options.questions() }),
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
          lastMessageAt: lastAt,
          ...(options.welcome && !options.noticeSeen
            ? {
                welcome: {
                  resident: {
                    kind: 'ai',
                    residentId: 'r1',
                    role: 'explainer',
                    colour: 'sun',
                    name: 'Nova',
                    label: 'AI · Explainer',
                  },
                  text: 'Welcome to Space room. Stars, planets, black holes and how we know any of it. Ask me anything here, or just say hello in General.',
                },
              }
            : {}),
          ...(state.away && options.away !== undefined
            ? {
                away: {
                  resident: {
                    kind: 'ai',
                    residentId: 'r2',
                    role: 'skeptic',
                    colour: 'lilac',
                    name: 'Halley',
                    label: 'AI · Skeptic',
                  },
                  since: new Date(Date.now() - 14 * 3_600_000).toISOString(),
                  state: options.away === 'preparing' ? 'preparing' : 'ready',
                  ...(options.away === 'preparing'
                    ? {}
                    : {
                        text: 'Two people compared dark matter with modified gravity.\nA new topic asks whether it can be detected directly, and one question about lensing is still open.',
                        coversFrom: new Date(Date.now() - 14 * 3_600_000).toISOString(),
                      }),
                  ...(options.away === 'folded' ? { folded: true } : {}),
                },
              }
            : {}),
        },
      });
    if (path === '/v1/rooms/channels/read') {
      const feed = options.feed?.();
      const watching = options.watchRow?.();
      const pinned = listed.filter((topic) => topic.pinned).map(channelRow);
      const threads = listed.filter((topic) => !topic.pinned).map(channelRow);
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: theRoom.roomId,
          ...(watching === undefined ? {} : { watch: { ...watching, live: true } }),
          channels: [
            {
              discussionId: generalId,
              kind: 'general',
              title: 'General',
              isNew: unseen.has(generalId),
              lastActivityAt: lastAt,
            },
            ...(feed === undefined ? [] : [{ kind: 'feed', title: 'Feed', lastActivityAt: lastAt, ...feed }]),
            ...pinned,
          ],
          threads: { rows: threads, total: threads.length },
        },
      });
    }
    if (path === '/v1/rooms/members/read') {
      const hereIds = new Set(faces.map((entry) => entry.person.personId));
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: theRoom.roomId,
          here: faces,
          notHere: [asha, kenji, ...absentMembers]
            .filter((member) => !hereIds.has(member.personId))
            .map((member, index) => ({
              person: member,
              lastHere: index === 0 ? { kind: 'last_night' } : { kind: 'days', days: 2 },
            })),
          residents: inhabitants,
          memberCount: 5,
        },
      });
    }
    if (path === '/v1/rooms/discussions/mark-read') {
      unseen.delete(body['discussionId'] as string);
      return route.fulfill({
        json: {
          version: 'rooms.v1',
          scope,
          roomId: theRoom.roomId,
          discussionId: body['discussionId'],
          readThroughSequence: body['throughSequence'],
        },
      });
    }
    if (path === '/v1/rooms/discussions/send') {
      const words = (body['body'] as { text: string }).text;
      // As the server stores them: the people the text names by handle (a resident's name stays plain here), and the quote of a reply.
      const mentions = [...words.matchAll(/(?<![\w.])@([\w.]+)/gu)].flatMap((hit) => {
        const named = [asha, kenji, person(3, 'Lena')].find((candidate) => candidate.handle === hit[1]);
        return named === undefined
          ? []
          : [{ kind: 'person' as const, person: named, start: hit.index, length: hit[0].length }];
      });
      const original = messages.find((message) => message.messageId === body['replyTo']);
      const sent = {
        ...text(messages.length + 1, ravi, words, 0),
        ...(mentions.length === 0 ? {} : { mentions }),
        ...(original === undefined || original.status !== 'available'
          ? {}
          : {
              replyTo: {
                messageId: original.messageId,
                sequence: original.sequence,
                original: {
                  status: 'available' as const,
                  author: original.author,
                  preview: original.body.kind === 'text' ? original.body.text : '',
                },
              },
            }),
      };
      messages.push(sent);
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: sent.recordedAt,
          replayed: false,
          outcome: 'accepted',
          operation: 'discussion.send',
          roomId: theRoom.roomId,
          discussionId: generalId,
          messageId: sent.messageId,
          messageSequence: sent.sequence,
        },
      });
    }
    if (path === '/v1/rooms/discussions/read')
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          room: faced,
          role: 'member',
          you: ravi,
          discussion: { discussionId: generalId, kind: 'general', title: 'General', pinned: false },
          canPost: true,
          inhabitants: inhabitants.map((entry) => ({ ...entry, ask: 'available' })),
          latestMessageSequence: messages.length,
          messages: messages.map((message) =>
            reactions.has(message.messageId) ? { ...message, reactions: reactions.get(message.messageId) } : message,
          ),
          limit: body['limit'],
          history: { kind: 'end' },
          catchUpCursor: cursor(messages.length),
        },
      });
    if (path === '/v1/rooms/discussions/changes') {
      // The client shows a sent message as its stored copy only once catch-up brings it (its own bubble has no chips, quote
      // or mentions): so hand over every message numbered after the cursor, as the server does.
      const seen = Number(/(\d+)$/u.exec(String(body['cursor']))?.[1] ?? messages.length);
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          limit: body['limit'],
          requestCursor: body['cursor'],
          changes: messages
            .filter((message) => message.sequence > seen)
            .map((message) => ({ changeSequence: message.sequence, message })),
          continuation: { kind: 'caught_up', cursor: cursor(messages.length) },
        },
      });
    }
    if (path === '/v1/rooms/topics/list') {
      const wanted = topics
        .filter((topic) => body['tag'] === undefined || topic.tag === body['tag'])
        .filter((topic) => body['sort'] !== 'unanswered' || !topic.answered);
      return route.fulfill({
        json: {
          ...base,
          status: 'ready',
          roomId: theRoom.roomId,
          sort: body['sort'],
          canPost: true,
          topics: wanted,
        },
      });
    }
    if (path === '/v1/rooms/away/dismiss') {
      state.away = false;
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'room.away-dismiss',
          roomId: theRoom.roomId,
        },
      });
    }
    if (path === '/v1/rooms/discussions/react') {
      // Only the reader reacts in this fixture: a kind is there with them in it, or gone.
      const messageId = body['messageId'] as string;
      const kind = body['kind'] as string;
      const rest = (reactions.get(messageId) ?? []).filter((reaction) => reaction.kind !== kind);
      if (body['present'] === true) rest.push({ kind, mine: true, people: [ravi] });
      if (rest.length === 0) reactions.delete(messageId);
      else reactions.set(messageId, rest);
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.react',
          roomId: theRoom.roomId,
          discussionId: body['discussionId'],
          messageId,
          kind,
          present: body['present'],
          changed: true,
        },
      });
    }
    if (path === '/v1/rooms/discussions/react') {
      // Only the reader reacts in this fixture: a kind is there with them in it, or gone.
      const messageId = body['messageId'] as string;
      const kind = body['kind'] as string;
      const rest = (reactions.get(messageId) ?? []).filter((reaction) => reaction.kind !== kind);
      if (body['present'] === true) rest.push({ kind, mine: true, people: [ravi] });
      if (rest.length === 0) reactions.delete(messageId);
      else reactions.set(messageId, rest);
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.react',
          roomId: room.roomId,
          discussionId: body['discussionId'],
          messageId,
          kind,
          present: body['present'],
          changed: true,
        },
      });
    }
    if (path === '/v1/rooms/discussions/useful')
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.useful',
          roomId: theRoom.roomId,
          discussionId: body['discussionId'],
          messageId: body['messageId'],
          useful: body['useful'],
        },
      });
    if (path === '/v1/rooms/inhabitants/ask') {
      const about = body['about'] as { kind: string } | undefined;
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'inhabitant.ask',
          roomId: theRoom.roomId,
          discussionId: body['discussionId'],
          residentId: about === undefined ? body['residentId'] : about.kind === 'about' ? 'r1' : 'r2',
          kind: about === undefined ? 'ask' : about.kind,
        },
      });
    }
    if (path === '/v1/rooms/discussions/create')
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'discussion.create',
          roomId: theRoom.roomId,
          discussionId: id(510),
        },
      });
    if (path === '/v1/rooms/presence')
      return route.fulfill({ json: { version: 'rooms.v1', scope, roomId: theRoom.roomId, state: body['state'] } });
    if (path === '/v1/rooms/preferences') {
      state.you = {
        ...state.you,
        ...(body['aiLevel'] === undefined ? {} : { aiLevel: body['aiLevel'] as RoomYou['aiLevel'] }),
        ...(body['keepOut'] === undefined ? {} : { keepOut: body['keepOut'] as boolean }),
        ...(body['notify'] === undefined ? {} : { notify: body['notify'] as RoomYou['notify'] }),
        ...(body['noticeSeen'] === true ? { noticeSeenAt: '2026-10-24T08:00:00.000Z' } : {}),
      };
      return route.fulfill({
        json: {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'room.preferences',
          roomId: theRoom.roomId,
          you: state.you,
        },
      });
    }
    if (path === '/v1/privacy/recording/read')
      return route.fulfill({
        json: {
          version: 'recording-policy.v1',
          ...body,
          scope,
          revision: 0,
          policy: options.recordingPaused === true ? { on: false, generation: 2 } : { on: true, generation: 1 },
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  return {
    calls,
    address: `/rooms/${theRoom.roomId}`,
    /** Omar mentions the reader in General; the app learns of it at its next read of Talk (a focus, a hint or the poll). */
    mentionArrives: () => {
      mention.arrived = true;
    },
  };
}

/**
 * The room's list of channels and threads: on a phone it is the sheet the title opens (opened here if it is not already), on a desktop
 * it is the left pane and there is nothing to open. Returns the list so a test can look in it.
 */
export async function channelList(page: Page): Promise<Locator> {
  const list = page.getByRole('navigation', { name: /: channels and threads$/u });
  const opener = page.getByRole('button', { name: 'Channels and threads in this room' });
  // The room has to load first: a desktop shows the list as a pane and has no button, a phone has the button and no list. Wait for
  // whichever the width gives, so the width decides and not the moment the page was looked at.
  await list.or(opener).first().waitFor({ state: 'visible' });
  if (!(await list.isVisible())) {
    await opener.click();
    await expect(list).toBeVisible();
  }
  return list;
}

/** Opens a channel or thread by its row in the list (its name starts with `name`). */
export async function openChannel(page: Page, name: string | RegExp) {
  const list = await channelList(page);
  await list.getByRole('link', { name: typeof name === 'string' ? new RegExp(`^${name}`, 'u') : name }).click();
}
