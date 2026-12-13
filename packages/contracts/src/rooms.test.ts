import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { RESIDENT_COLOURS, ROOM_KIT_VERSION, ROOM_SWATCHES } from './room-identity.js';
import {
  AI_INHABITANT_BLURBS,
  AI_INHABITANT_LABELS,
  AiAuthorSchema,
  ResidentIdSchema,
  ResidentRoleSchema,
  CreatePrivateRoomSchema,
  CreateRoomLinkResultSchema,
  CreateRoomLinkSchema,
  DeleteRoomSchema,
  JoinRoomByLinkResultSchema,
  JoinRoomByLinkSchema,
  RevokeRoomLinkSchema,
  ResolveRoomLinkSchema,
  RoomLinkPreviewSchema,
  RoomLinkTokenSchema,
  MarkRoomReadSchema,
  RenameRoomSchema,
  RoomKindSchema,
  RoomSummarySchema,
  ROOM_COUNT_AND_ACTIVITY_FIELDS,
  ROOM_HERE_COUNT_FROM,
  ROOM_MEMBERS_LISTED_MAX,
  ROOM_THREADS_LISTED_MAX,
  RoomChannelRowSchema,
  RoomChannelsSchema,
  RoomLastHereSchema,
  RoomMembersSchema,
  RoomDiscussionKindSchema,
  RoomHereSchema,
  ROOM_REACTION_PEOPLE_MAX,
  ReactToRoomMessageSchema,
  RoomMemorySchema,
  RoomListItemSchema,
  RoomMentionSchema,
  RoomMessageSchema,
  RoomReactionsSchema,
  RoomSpeechTriggerSchema,
  SendRoomMessageSchema,
  RoomViewSchema,
  RoomYouSchema,
  SetRoomPreferencesSchema,
  SetRoomPresenceSchema,
  roomsContract,
} from './rooms.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const face = (n: number, you = false) => ({
  person: {
    kind: 'person' as const,
    personId: id(n),
    handle: `ci.person${String(n)}`,
    displayName: `Person ${String(n)}`,
  },
  you,
});

describe('who is here (D-069)', () => {
  it('allows faces without a number below three people and refuses a number there', () => {
    expect(RoomHereSchema.safeParse({ faces: [] }).success).toBe(true);
    expect(RoomHereSchema.safeParse({ faces: [face(1, true)] }).success).toBe(true);
    expect(RoomHereSchema.safeParse({ faces: [face(1, true), face(2)] }).success).toBe(true);
    // "1 online" and "0 online" cannot be said: no count below the threshold, whatever the faces are.
    for (const count of [0, 1, 2]) {
      expect(RoomHereSchema.safeParse({ faces: [], count }).success, String(count)).toBe(false);
      expect(RoomHereSchema.safeParse({ faces: [face(1, true), face(2)], count }).success, String(count)).toBe(false);
    }
  });

  it('requires the number from three faces, and never one smaller than the faces shown', () => {
    const three = [face(1, true), face(2), face(3)];
    expect(RoomHereSchema.safeParse({ faces: three }).success).toBe(false);
    expect(RoomHereSchema.safeParse({ faces: three, count: ROOM_HERE_COUNT_FROM }).success).toBe(true);
    expect(RoomHereSchema.safeParse({ faces: three, count: 40 }).success).toBe(true);
    expect(RoomHereSchema.safeParse({ faces: [...three, face(4)], count: 3 }).success).toBe(false);
  });

  it('has no place for an AI inhabitant among the faces', () => {
    const ai = { person: { kind: 'ai', residentId: 'r1', role: 'explainer', label: 'AI · Explainer' }, you: false };
    expect(RoomHereSchema.safeParse({ faces: [face(1, true), ai] }).success).toBe(false);
  });

  it('puts the allow-listed fields on a member view only: a preview carries no count or activity', () => {
    const preview = {
      version: 'rooms.v1',
      scope: { accountId: id(1), privacyEpoch: 1 },
      readId: id(2),
      status: 'preview',
      room: {
        roomId: id(3),
        name: 'Room',
        kind: 'library',
        description: 'A room',
        topic: { kind: 'system', id: 'machine-learning', label: 'Machine learning' },
        joinRule: 'open',
        status: 'open',
      },
      hasModerator: false,
      inhabitants: [],
      invited: false,
      join: { allowed: true },
    };
    expect(RoomViewSchema.safeParse(preview).success).toBe(true);
    for (const field of ['here', 'memberTotal', 'lastMessageAt', 'you'])
      expect(RoomViewSchema.safeParse({ ...preview, [field]: 1 }).success, field).toBe(false);
  });
});

describe('the room list badges', () => {
  const room = {
    roomId: id(3),
    name: 'Black Hole Hours',
    kind: 'library' as const,
    description: 'A room',
    topic: { kind: 'system' as const, id: 'physics', label: 'Physics' },
    joinRule: 'open' as const,
    status: 'open' as const,
  };

  it('carries the setting and the two figures for a member, and none of them for an invitation', () => {
    expect(
      RoomListItemSchema.safeParse({ room, standing: 'member', notify: 'all', unread: 99, mentions: 3 }).success,
    ).toBe(true);
    expect(RoomListItemSchema.safeParse({ room, standing: 'invited' }).success).toBe(true);
  });

  it('never says more than 99, so the client shows 99+', () => {
    expect(RoomListItemSchema.safeParse({ room, standing: 'member', notify: 'all', unread: 100 }).success).toBe(false);
    expect(RoomListItemSchema.safeParse({ room, standing: 'member', notify: 'all', mentions: 100 }).success).toBe(
      false,
    );
    expect(RoomListItemSchema.safeParse({ room, standing: 'member', unread: -1 }).success).toBe(false);
  });
});

describe('a member’s own settings and presence', () => {
  const command = { version: 'rooms.v1' as const, commandId: id(9), roomId: id(3) };

  it('needs at least one thing to change, and takes the notice only as read', () => {
    expect(SetRoomPreferencesSchema.safeParse(command).success).toBe(false);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, aiLevel: 'off' }).success).toBe(true);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, keepOut: false }).success).toBe(true);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, noticeSeen: true }).success).toBe(true);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, noticeSeen: false }).success).toBe(false);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, aiLevel: 'loud' }).success).toBe(false);
  });

  it('sets what the member is told about a room to one of three choices', () => {
    for (const notify of ['all', 'mentions', 'off'])
      expect(SetRoomPreferencesSchema.safeParse({ ...command, notify }).success, notify).toBe(true);
    expect(SetRoomPreferencesSchema.safeParse({ ...command, notify: 'loud' }).success).toBe(false);
  });

  it('says only here or away about a room, with no clock time from the client', () => {
    const base = { version: 'rooms.v1' as const, roomId: id(3) };
    expect(SetRoomPresenceSchema.safeParse({ ...base, state: 'here' }).success).toBe(true);
    expect(SetRoomPresenceSchema.safeParse({ ...base, state: 'away' }).success).toBe(true);
    expect(SetRoomPresenceSchema.safeParse({ ...base, state: 'online' }).success).toBe(false);
    expect(SetRoomPresenceSchema.safeParse({ ...base, state: 'here', at: '2026-10-24T08:00:00Z' }).success).toBe(false);
  });

  it('serves the new routes beside the old ones', () => {
    expect(Object.keys(roomsContract)).toEqual(expect.arrayContaining(['preferences', 'presence', 'read', 'send']));
  });
});

/** The node kinds of a zod v4 schema the walk below looks into; any other composite kind fails the test loudly. */
interface Def {
  readonly type: string;
  readonly shape?: Record<string, z.ZodType>;
  readonly options?: readonly z.ZodType[];
  readonly element?: z.ZodType;
  readonly innerType?: z.ZodType;
  readonly in?: z.ZodType;
  readonly out?: z.ZodType;
  readonly left?: z.ZodType;
  readonly right?: z.ZodType;
  readonly valueType?: z.ZodType;
  readonly items?: readonly z.ZodType[];
  readonly entries?: unknown;
}
const LEAVES = new Set(['string', 'number', 'int', 'boolean', 'literal', 'enum', 'null', 'undefined', 'date', 'any']);
/**
 * A key speaks of a count or of activity when one of its camelCase words does, or it starts with lastMessage,
 * lastActivity or lastReply (who spoke last), or it says whether anyone has answered. `mentions` is a count only
 * when it is a number (a room's badge); on a message it lists what the text names.
 */
const SPEAKS_OF_PEOPLE_OR_ACTIVITY = (key: string, child: z.ZodType): boolean =>
  /^last(Message|Activity|Reply)/.test(key) ||
  (key === 'mentions' && isNumber(child)) ||
  (key.match(/[A-Z]?[a-z]+/g) ?? []).some((word) =>
    /^(count|total|online|here|active|unread|seen|answered)$/.test(word.toLowerCase()),
  );

/** Whether a schema is a number, through any `optional` or `nullable` around it. */
function isNumber(schema: z.ZodType): boolean {
  const def = (schema as unknown as { _zod: { def: Def } })._zod.def;
  if (def.type === 'number') return true;
  return def.innerType === undefined ? false : isNumber(def.innerType);
}

/** Every key path of a schema whose name matches, with the `status` branch it sits on. */
function matchingKeys(schema: z.ZodType, path: string, view: string | undefined, found: string[]): void {
  const def = (schema as unknown as { _zod: { def: Def } })._zod.def;
  if (LEAVES.has(def.type)) return;
  if (def.type === 'object') {
    const shape = def.shape ?? {};
    const status =
      shape['status'] === undefined
        ? undefined
        : (shape['status'] as unknown as { _zod: { def: { values?: string[] } } })._zod.def.values?.[0];
    const here = status ?? view;
    for (const [key, child] of Object.entries(shape)) {
      const next = path === '' ? key : `${path}.${key}`;
      if (SPEAKS_OF_PEOPLE_OR_ACTIVITY(key, child)) found.push(`${here ?? ''}|${next}`);
      matchingKeys(child, next, here, found);
    }
    return;
  }
  const inner = [
    def.element,
    def.innerType,
    def.in,
    def.left,
    def.right,
    def.valueType,
    ...(def.options ?? []),
    ...(def.items ?? []),
  ];
  const composite = [
    'union',
    'array',
    'optional',
    'nullable',
    'readonly',
    'default',
    'pipe',
    'intersection',
    'record',
    'tuple',
  ];
  if (!composite.includes(def.type)) throw new Error(`The walk does not know zod kind "${def.type}" at ${path}`);
  for (const child of inner) if (child !== undefined) matchingKeys(child, path, view, found);
}

describe('the allow-list of counts and activity (D-069)', () => {
  const found = (): string[] => {
    const all: string[] = [];
    for (const [route, procedure] of Object.entries(roomsContract)) {
      const keys: string[] = [];
      matchingKeys((procedure as { '~orpc': { outputSchema: z.ZodType } })['~orpc'].outputSchema, '', undefined, keys);
      all.push(...keys.map((key) => `${route}|${key}`));
    }
    return [...new Set(all)].sort();
  };

  it('names every answer key that speaks of a count, a total, presence or activity, and no other', () => {
    const allowed = ROOM_COUNT_AND_ACTIVITY_FIELDS.map(
      (field) => `${field.route}|${field.view ?? ''}|${field.path}`,
    ).sort();
    expect(found()).toEqual(allowed);
  });

  it("puts the room's own counts only on the member view, never on a list, a preview or a station", () => {
    const onRead = found().filter((entry) => entry.startsWith('read|'));
    expect(onRead.length).toBeGreaterThan(0);
    expect(onRead.every((entry) => entry.startsWith('read|member|'))).toBe(true);
    for (const route of ['stations', 'join', 'leave', 'invite', 'moderate'])
      expect(
        found().filter((entry) => entry.startsWith(`${route}|`)),
        route,
      ).toEqual([]);
  });

  it('puts only the reader’s own unread and mention figures on the room list, and nothing about anyone else', () => {
    expect(found().filter((entry) => entry.startsWith('list|'))).toEqual([
      'list|ready|items.mentions',
      'list|ready|items.unread',
    ]);
  });
});

describe('the values stored rows may no longer hold (migration 0139)', () => {
  it('has no Today or introduction discussion', () => {
    expect(RoomDiscussionKindSchema.options).toEqual(['general', 'topic', 'find']);
  });

  it('has no scout among the reasons a resident speaks', () => {
    expect(RoomSpeechTriggerSchema.safeParse('scout_find').success).toBe(false);
    expect(RoomSpeechTriggerSchema.safeParse('feed_find').success).toBe(true);
  });

  it('says the residents wrote what is remembered, never a moderator', () => {
    expect(RoomMemorySchema.safeParse({ state: 'ready', text: 'People compared tides.' }).success).toBe(true);
    expect(
      RoomMemorySchema.safeParse({ state: 'ready', text: 'People compared tides.', by: 'moderator' }).success,
    ).toBe(false);
  });
});

describe('replies, reactions and mentions on room messages', () => {
  const command = { version: 'rooms.v1' as const, commandId: id(9), roomId: id(3), discussionId: id(4) };
  const person = face(1).person;
  const resident = {
    kind: 'ai' as const,
    residentId: 'r1',
    role: 'explainer' as const,
    name: 'Vega',
    colour: 'mint' as const,
    label: 'AI · Explainer',
  };
  const available = {
    messageId: id(20),
    sequence: 5,
    status: 'available' as const,
    author: person,
    recordedAt: '2026-10-24T08:00:00.000Z',
    body: { kind: 'text' as const, text: 'hello @vega' },
  };

  it('lets a text message reply to a message and refuses a reply from a card', () => {
    const text = { kind: 'text' as const, text: 'yes' };
    expect(SendRoomMessageSchema.safeParse({ ...command, body: text, replyTo: id(20) }).success).toBe(true);
    expect(SendRoomMessageSchema.safeParse({ ...command, body: text }).success).toBe(true);
    const card = { kind: 'content' as const, target: { assetId: id(30), assetRevision: 1 } };
    expect(SendRoomMessageSchema.safeParse({ ...command, body: card }).success).toBe(true);
    expect(SendRoomMessageSchema.safeParse({ ...command, body: card, replyTo: id(20) }).success).toBe(false);
    expect(SendRoomMessageSchema.safeParse({ ...command, body: text, replyTo: 'not-an-id' }).success).toBe(false);
  });

  it('reacts with one of the five kinds, present or not', () => {
    const react = { ...command, messageId: id(20), kind: 'heart' as const, present: true };
    expect(ReactToRoomMessageSchema.safeParse(react).success).toBe(true);
    expect(ReactToRoomMessageSchema.safeParse({ ...react, kind: 'thumbs_up' }).success).toBe(false);
    expect(ReactToRoomMessageSchema.safeParse({ ...react, present: undefined }).success).toBe(false);
    expect(Object.keys(roomsContract)).toContain('react');
  });

  it('lists each kind once and at most as many people as a pill may show', () => {
    const pill = (kind: 'heart' | 'spark', people: number) => ({
      kind,
      mine: false,
      people: Array.from({ length: people }, (_, index) => face(index + 1).person),
    });
    expect(RoomReactionsSchema.safeParse([pill('spark', 1), pill('heart', ROOM_REACTION_PEOPLE_MAX)]).success).toBe(
      true,
    );
    expect(RoomReactionsSchema.safeParse([pill('heart', ROOM_REACTION_PEOPLE_MAX + 1)]).success).toBe(false);
    expect(RoomReactionsSchema.safeParse([pill('heart', 0)]).success).toBe(false);
    expect(RoomReactionsSchema.safeParse([pill('heart', 1), pill('heart', 2)]).success).toBe(false);
    expect(RoomReactionsSchema.safeParse([]).success).toBe(false);
  });

  it('names a person or a resident in a mention, never an unchecked name', () => {
    expect(RoomMentionSchema.safeParse({ kind: 'person', person, start: 6, length: 5 }).success).toBe(true);
    expect(RoomMentionSchema.safeParse({ kind: 'resident', resident, start: 6, length: 5 }).success).toBe(true);
    expect(RoomMentionSchema.safeParse({ kind: 'resident', resident: person, start: 6, length: 5 }).success).toBe(
      false,
    );
    expect(RoomMentionSchema.safeParse({ kind: 'person', person, start: 6, length: 1 }).success).toBe(false);
    expect(RoomMentionSchema.safeParse({ kind: 'person', person, start: -1, length: 5 }).success).toBe(false);
    expect(RoomMentionSchema.safeParse({ kind: 'person', name: 'Mira', start: 0, length: 5 }).success).toBe(false);
  });

  it('carries a quote whose original may be a resident, and the other extras, on an available message', () => {
    const quote = (author: unknown) => ({
      messageId: id(21),
      sequence: 4,
      original: { status: 'available', author, preview: 'the first words' },
    });
    expect(RoomMessageSchema.safeParse({ ...available, replyTo: quote(resident) }).success).toBe(true);
    expect(RoomMessageSchema.safeParse({ ...available, replyTo: quote(person) }).success).toBe(true);
    expect(
      RoomMessageSchema.safeParse({
        ...available,
        replyTo: { messageId: id(21), sequence: 4, original: { status: 'unavailable' } },
      }).success,
    ).toBe(true);
    expect(
      RoomMessageSchema.safeParse({
        ...available,
        reactions: [{ kind: 'spark', mine: true, people: [person] }],
        mentions: [{ kind: 'resident', resident, start: 6, length: 5 }],
        mentionsYou: true,
      }).success,
    ).toBe(true);
    expect(RoomMessageSchema.safeParse({ ...available, mentionsYou: false }).success).toBe(false);
    expect(RoomMessageSchema.safeParse({ ...available, mentions: [] }).success).toBe(false);
  });

  it('puts none of these on a marker', () => {
    expect(
      RoomMessageSchema.safeParse({ messageId: id(20), sequence: 5, status: 'removed', reactions: [] }).success,
    ).toBe(false);
  });
});

describe('the channel list, the people panel and the read mark', () => {
  const scope = { accountId: id(1), privacyEpoch: 1 };
  const envelope = { version: 'rooms.v1' as const, scope, readId: id(2) };
  const row = (n: number, extra: Record<string, unknown> = {}) => ({
    discussionId: id(100 + n),
    kind: 'topic' as const,
    title: `Thread ${String(n)}`,
    isNew: false,
    lastActivityAt: '2026-10-24T08:00:00.000Z',
    replyCount: 2,
    ...extra,
  });
  const ready = (extra: Record<string, unknown> = {}) => ({
    ...envelope,
    status: 'ready' as const,
    roomId: id(3),
    channels: [row(1, { kind: 'general' })],
    threads: { rows: [row(2)], total: 1 },
    ...extra,
  });

  it('serves the three routes beside the old ones', () => {
    expect(Object.keys(roomsContract)).toEqual(expect.arrayContaining(['channels', 'people', 'markRead']));
  });

  it('draws one shape for every row, with no free text but the title', () => {
    expect(RoomChannelsSchema.safeParse(ready()).success).toBe(true);
    expect(
      RoomChannelRowSchema.safeParse(row(1, { kind: 'debate', closesAt: '2026-10-26T08:00:00.000Z' })).success,
    ).toBe(true);
    expect(RoomChannelRowSchema.safeParse(row(1, { kind: 'question', waiting: true })).success).toBe(true);
    expect(RoomChannelRowSchema.safeParse(row(1, { waiting: false })).success).toBe(false);
    expect(RoomChannelRowSchema.safeParse(row(1, { kind: 'today' })).success).toBe(false);
    expect(RoomChannelRowSchema.safeParse(row(1, { line: 'asks a thing' })).success).toBe(false);
  });

  it('names a live Watch session by its Reel and nothing else', () => {
    const watch = { sessionId: id(7), title: 'A Star in Balance', live: true };
    expect(RoomChannelsSchema.safeParse(ready({ watch })).success).toBe(true);
    expect(RoomChannelsSchema.safeParse(ready({ watch: { ...watch, live: false } })).success).toBe(false);
    expect(RoomChannelsSchema.safeParse(ready({ watch: { ...watch, watching: 3 } })).success).toBe(false);
  });

  it('lists at most as many threads as the list names itself', () => {
    const rows = Array.from({ length: ROOM_THREADS_LISTED_MAX + 1 }, (_, index) => row(index + 2));
    expect(
      RoomChannelsSchema.safeParse(ready({ threads: { rows: rows.slice(0, ROOM_THREADS_LISTED_MAX), total: 9 } }))
        .success,
    ).toBe(true);
    expect(RoomChannelsSchema.safeParse(ready({ threads: { rows, total: 9 } })).success).toBe(false);
  });

  it('says last here in steps and never as a time', () => {
    for (const lastHere of [
      { kind: 'today_hours', hours: 1 },
      { kind: 'today_hours', hours: 12 },
      { kind: 'today_hours', hours: 23 },
      { kind: 'last_night' },
      { kind: 'days', days: 6 },
      { kind: 'weeks', weeks: 4 },
      { kind: 'long_ago' },
    ])
      expect(RoomLastHereSchema.safeParse(lastHere).success, JSON.stringify(lastHere)).toBe(true);
    for (const lastHere of [
      { kind: 'today_hours', hours: 0 },
      { kind: 'today_hours', hours: 24 },
      { kind: 'days', days: 7 },
      { kind: 'weeks', weeks: 5 },
      { kind: 'last_night', at: '2026-10-23T21:00:00.000Z' },
      { kind: 'at', at: '2026-10-23T21:00:00.000Z' },
    ])
      expect(RoomLastHereSchema.safeParse(lastHere).success, JSON.stringify(lastHere)).toBe(false);
  });

  it('lists the people of a small room, the reader first, and the residents with their one-line role', () => {
    const resident = {
      residentId: 'r1',
      role: 'explainer',
      name: 'Nova',
      colour: 'mint',
      label: 'AI · Explainer',
      blurb: 'Explains, with finds from the library',
    };
    const members = {
      ...envelope,
      status: 'ready' as const,
      roomId: id(3),
      here: [face(1, true), face(2)],
      notHere: [{ person: face(3).person, lastHere: { kind: 'days', days: 2 } }, { person: face(4).person }],
      residents: [resident],
      memberCount: 4,
    };
    expect(RoomMembersSchema.safeParse(members).success).toBe(true);
    expect(RoomMembersSchema.safeParse({ ...members, notHere: undefined }).success).toBe(true);
    expect(RoomMembersSchema.safeParse({ ...members, residents: [{ ...resident, label: 'a person' }] }).success).toBe(
      false,
    );
    const crowd = Array.from({ length: ROOM_MEMBERS_LISTED_MAX + 1 }, (_, index) => ({
      person: face(index + 10).person,
    }));
    expect(RoomMembersSchema.safeParse({ ...members, notHere: crowd }).success).toBe(false);
  });

  it('may say when each person of an engine room joined, and nothing finer than a time', () => {
    const members = {
      ...envelope,
      status: 'ready' as const,
      roomId: id(3),
      here: [{ ...face(1, true), joinedAt: '2026-10-20T21:02:00.000Z' }],
      notHere: [{ person: face(3).person, joinedAt: '2026-10-21T08:00:00.000Z' }],
      residents: [],
      memberCount: 2,
    };
    expect(RoomMembersSchema.safeParse(members).success).toBe(true);
    expect(RoomMembersSchema.safeParse({ ...members, here: [{ ...face(1, true), joinedAt: 'Tuesday' }] }).success).toBe(
      false,
    );
    expect(
      RoomMembersSchema.safeParse({ ...members, notHere: [{ person: face(3).person, joinedAt: 7 }] }).success,
    ).toBe(false);
  });

  it('gives a stranger one answer, whatever the reason', () => {
    expect(RoomChannelsSchema.safeParse({ ...envelope, status: 'unavailable' }).success).toBe(true);
    expect(RoomMembersSchema.safeParse({ ...envelope, status: 'unavailable' }).success).toBe(true);
    expect(RoomMembersSchema.safeParse({ ...envelope, status: 'unavailable', reason: 'removed' }).success).toBe(false);
  });

  it('asks for a mark with the discussion and a sequence of one or more, and nothing else', () => {
    const mark = { version: 'rooms.v1' as const, roomId: id(3), discussionId: id(4), throughSequence: 12 };
    expect(MarkRoomReadSchema.safeParse(mark).success).toBe(true);
    for (const bad of [
      { ...mark, throughSequence: 0 },
      { ...mark, throughSequence: 1.5 },
      { ...mark, commandId: id(5) },
    ])
      expect(MarkRoomReadSchema.safeParse(bad).success).toBe(false);
  });
});

describe('private rooms', () => {
  const kit = {
    palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
    emblem: { frame: 'circle', glyph: 'ringed-planet' },
    motif: 'constellation',
    motion: 'twinkle',
    cast: { explainer: 'star', skeptic: 'hourglass' },
  };
  const make = {
    version: 'rooms.v1',
    commandId: id(1),
    name: 'Sunday gang',
    look: kit,
    friendPersonIds: [id(2), id(3)],
  };

  it('names three kinds of room', () => {
    expect(RoomKindSchema.options).toEqual(['engine', 'private', 'library']);
  });

  it('lets a room summary of a private room have no topic, and a library room keep one', () => {
    const summary = {
      roomId: id(3),
      name: 'Sunday gang',
      kind: 'private',
      description: 'A private room for friends.',
      joinRule: 'invite_only',
      status: 'open',
    };
    expect(RoomSummarySchema.safeParse(summary).success).toBe(true);
    expect(RoomSummarySchema.safeParse({ ...summary, kind: undefined }).success).toBe(false);
    expect(RoomSummarySchema.safeParse({ ...summary, kind: 'public' }).success).toBe(false);
  });

  it('asks for a name, a look and friends, and nothing else', () => {
    expect(CreatePrivateRoomSchema.safeParse(make).success).toBe(true);
    expect(CreatePrivateRoomSchema.safeParse({ ...make, friendPersonIds: [] }).success).toBe(true);
    for (const bad of [
      { ...make, name: '   ' },
      { ...make, name: 'x'.repeat(81) },
      { ...make, name: 'tab\there' },
      { ...make, look: { ...kit, motion: 'spin' } },
      { ...make, friendPersonIds: [id(2), id(2)] },
      { ...make, friendPersonIds: ['not-a-person'] },
      { ...make, topic: { kind: 'system', id: 'physics' } },
    ])
      expect(CreatePrivateRoomSchema.safeParse(bad).success).toBe(false);
  });

  it('trims a name and keeps any words in it', () => {
    expect(CreatePrivateRoomSchema.parse({ ...make, name: '  Quiz night 🎲  ' }).name).toBe('Quiz night 🎲');
    expect(RenameRoomSchema.parse({ version: 'rooms.v1', commandId: id(1), roomId: id(4), name: ' New ' }).name).toBe(
      'New',
    );
  });
});

describe('private room links', () => {
  const token = `ksri_${'A'.repeat(43)}`;
  const base = { version: 'rooms.v1' as const };
  const scope = { accountId: id(20), privacyEpoch: 1 };
  const maker = { kind: 'person' as const, personId: id(21), handle: 'ci.maker', displayName: 'Maker' };
  const kit = {
    palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
    emblem: { frame: 'circle', glyph: 'ringed-planet' },
    motif: 'constellation',
    motion: 'twinkle',
    cast: { explainer: 'star', skeptic: 'hourglass' },
  };

  it('takes only a ksri_ secret of 43 URL-safe characters, and no other kind of secret', () => {
    expect(RoomLinkTokenSchema.safeParse(token).success).toBe(true);
    expect(RoomLinkTokenSchema.safeParse(`ksri_${'a-_9'.repeat(10)}abc`).success).toBe(true);
    for (const bad of [
      `ksfi_${'A'.repeat(43)}`,
      `kssh_${'A'.repeat(43)}`,
      `ksri_${'A'.repeat(42)}`,
      `ksri_${'A'.repeat(44)}`,
      `ksri_${'A'.repeat(42)}+`,
      `KSRI_${'A'.repeat(43)}`,
      '',
    ])
      expect(RoomLinkTokenSchema.safeParse(bad).success, bad).toBe(false);
  });

  it('asks for a room and nothing else to make, take back or delete', () => {
    const command = { ...base, commandId: id(1), roomId: id(2) };
    for (const schema of [CreateRoomLinkSchema, RevokeRoomLinkSchema, DeleteRoomSchema]) {
      expect(schema.safeParse(command).success).toBe(true);
      expect(schema.safeParse({ ...command, token }).success).toBe(false);
      expect(schema.safeParse({ ...command, roomId: 'not-a-room' }).success).toBe(false);
    }
  });

  it('shows the secret once: with the first answer to making a link, and never with a replay', () => {
    const acceptance = {
      ...base,
      scope,
      commandId: id(1),
      recordedAt: '2026-12-12T10:00:00.000Z',
      replayed: false,
      outcome: 'accepted' as const,
      operation: 'room.link-create' as const,
      roomId: id(2),
      linkId: id(3),
      expiresAt: '2026-12-19T10:00:00.000Z',
    };
    expect(CreateRoomLinkResultSchema.safeParse({ acceptance, delivery: { status: 'available', token } }).success).toBe(
      true,
    );
    expect(
      CreateRoomLinkResultSchema.safeParse({
        acceptance: { ...acceptance, replayed: true },
        delivery: { status: 'unavailable' },
      }).success,
    ).toBe(true);
    expect(
      CreateRoomLinkResultSchema.safeParse({
        acceptance: { ...acceptance, replayed: true },
        delivery: { status: 'available', token },
      }).success,
    ).toBe(false);
    expect(
      CreateRoomLinkResultSchema.safeParse({ acceptance, delivery: { status: 'available', token: 'ksri_short' } })
        .success,
    ).toBe(false);
  });

  it('resolves a secret and joins by one; the preview and the join name no room until the holder joins', () => {
    expect(ResolveRoomLinkSchema.safeParse({ ...base, readId: id(1), token }).success).toBe(true);
    expect(ResolveRoomLinkSchema.safeParse({ ...base, readId: id(1), token, roomId: id(2) }).success).toBe(false);
    expect(JoinRoomByLinkSchema.safeParse({ ...base, commandId: id(1), token }).success).toBe(true);
    expect(JoinRoomByLinkSchema.safeParse({ ...base, commandId: id(1), token, roomId: id(2) }).success).toBe(false);
    expect(JoinRoomByLinkSchema.safeParse({ ...base, commandId: id(1) }).success).toBe(false);
  });

  it('says the same thing for every link that cannot be used, and a name, a look, a maker, up to three faces and a count for one that can', () => {
    const read = { ...base, readId: id(1), scope };
    expect(RoomLinkPreviewSchema.safeParse({ ...read, status: 'unavailable' }).success).toBe(true);
    expect(RoomLinkPreviewSchema.safeParse({ ...read, status: 'unavailable', name: 'Sunday gang' }).success).toBe(
      false,
    );
    const available = {
      ...read,
      status: 'available' as const,
      name: 'Sunday gang',
      identity: { kit: { ...kit, version: ROOM_KIT_VERSION } },
      maker,
      faces: [maker],
      memberCount: 4,
    };
    expect(RoomLinkPreviewSchema.safeParse(available).success).toBe(true);
    expect(RoomLinkPreviewSchema.safeParse({ ...available, faces: [maker, maker, maker] }).success).toBe(true);
    expect(RoomLinkPreviewSchema.safeParse({ ...available, faces: [maker, maker, maker, maker] }).success).toBe(false);
    expect(RoomLinkPreviewSchema.safeParse({ ...available, roomId: id(2) }).success).toBe(false);
  });

  it('answers a join with the room it joined, or with exactly why a real link did not let the holder in', () => {
    const accepted = {
      ...base,
      scope,
      commandId: id(1),
      recordedAt: '2026-12-12T10:00:00.000Z',
      replayed: false,
      outcome: 'accepted' as const,
      operation: 'room.link-join' as const,
      roomId: id(2),
      joined: true,
    };
    expect(JoinRoomByLinkResultSchema.safeParse(accepted).success).toBe(true);
    expect(JoinRoomByLinkResultSchema.safeParse({ ...accepted, joined: false }).success).toBe(true);
    for (const reason of ['link_expired', 'link_revoked', 'room_full'])
      expect(
        JoinRoomByLinkResultSchema.safeParse({ ...base, scope, commandId: id(1), outcome: 'refused', reason }).success,
        reason,
      ).toBe(true);
    for (const reason of ['unavailable', 'blocked', 'removed'])
      expect(
        JoinRoomByLinkResultSchema.safeParse({ ...base, scope, commandId: id(1), outcome: 'refused', reason }).success,
        reason,
      ).toBe(false);
    // A refusal names no room.
    expect(
      JoinRoomByLinkResultSchema.safeParse({
        ...base,
        scope,
        commandId: id(1),
        outcome: 'refused',
        reason: 'room_full',
        roomId: id(2),
      }).success,
    ).toBe(false);
  });

  it('lists its routes among the maker’s and the member’s', () => {
    expect(Object.keys(roomsContract)).toEqual(
      expect.arrayContaining(['createLink', 'revokeLink', 'resolveLink', 'joinByLink', 'deleteRoom']),
    );
  });
});

describe('a member’s own invite link on the room view', () => {
  const you = { aiLevel: 'off' as const, notify: 'all' as const, keepOut: false };

  it('says only when the link ends, and no secret or other field', () => {
    expect(RoomYouSchema.safeParse(you).success).toBe(true);
    expect(RoomYouSchema.safeParse({ ...you, link: { expiresAt: '2026-12-19T10:00:00.000Z' } }).success).toBe(true);
    expect(RoomYouSchema.safeParse({ ...you, link: {} }).success).toBe(false);
    expect(
      RoomYouSchema.safeParse({
        ...you,
        link: { expiresAt: '2026-12-19T10:00:00.000Z', token: `ksri_${'a'.repeat(43)}` },
      }).success,
    ).toBe(false);
  });
});

describe('a resident of a room (Rooms v6: four roles, a face written for the room)', () => {
  const author = {
    kind: 'ai' as const,
    residentId: 'r1',
    role: 'storyteller' as const,
    name: 'Wren',
    colour: 'amber' as const,
    label: 'AI · Storyteller',
  };

  it('is one of four roles, each with its label and its words, and names itself by an ID inside its room', () => {
    expect(ResidentRoleSchema.options).toEqual(['explainer', 'skeptic', 'storyteller', 'connector']);
    for (const role of ResidentRoleSchema.options) {
      expect(AI_INHABITANT_LABELS[role]).toMatch(/^AI · /);
      expect(AI_INHABITANT_BLURBS[role].length).toBeGreaterThan(0);
    }
    for (const id of ['r1', 'r2', 'r3']) expect(ResidentIdSchema.safeParse(id).success).toBe(true);
    for (const id of ['explainer', 'r0', 'r10', 'R1', ''])
      expect(ResidentIdSchema.safeParse(id).success, id).toBe(false);
  });

  it('is drawn as an author with its ID, role, name, colour word and the label of its role, and never without the label', () => {
    expect(AiAuthorSchema.safeParse(author).success).toBe(true);
    expect(AiAuthorSchema.safeParse({ ...author, label: 'AI · Skeptic' }).success).toBe(false);
    expect(AiAuthorSchema.safeParse({ ...author, role: 'moderator' }).success).toBe(false);
    expect(AiAuthorSchema.safeParse({ ...author, inhabitant: 'explainer' }).success).toBe(false);
    const { colour: _colour, ...withoutColour } = author;
    expect(AiAuthorSchema.safeParse(withoutColour).success).toBe(false);
  });

  it('wears a colour from the resident colours, which are swatches of the kit, and nothing else', () => {
    for (const colour of RESIDENT_COLOURS) expect(ROOM_SWATCHES[colour], colour).toMatch(/^#[0-9A-F]{6}$/);
    expect(AiAuthorSchema.safeParse({ ...author, colour: '#ff0000' }).success).toBe(false);
    expect(AiAuthorSchema.safeParse({ ...author, colour: 'midnight' }).success).toBe(false);
  });
});
