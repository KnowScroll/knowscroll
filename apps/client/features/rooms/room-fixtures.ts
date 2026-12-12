import type {
  RoomChannelsController,
  RoomChannelsReady,
  RoomChannelsState,
  RoomController,
  RoomMembersController,
  RoomMembersReady,
  RoomMembersState,
  RoomState,
} from '@knowscroll/client-core';
import type { RoomChannelRow, RoomView } from '@knowscroll/contracts';
import type { RoomWorkspaceValue } from './room-workspace-context';

/** Authored fixtures for the room screens' tests: a member's room, its channel list, its people. Nothing here is product data. */
export type Member = Extract<RoomView, { status: 'member' }>;

export const id = (n: number) => `0199d000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: name,
});
export const face = (n: number, name: string, you = false) => ({ person: person(n, name), you });

export const room = {
  roomId: id(1),
  name: 'Space room',
  description: 'Stars, planets, black holes.',
  topic: { kind: 'system' as const, id: 'astronomy', label: 'Astronomy' },
  kind: 'library' as const,
  joinRule: 'open' as const,
  status: 'open' as const,
};
export const inhabitants = [
  {
    residentId: 'r1',
    role: 'explainer' as const,
    name: 'Nova',
    colour: 'sun' as const,
    label: 'AI · Explainer',
    blurb: 'Explains, with finds from the library',
  },
  {
    residentId: 'r2',
    role: 'skeptic' as const,
    name: 'Halley',
    colour: 'lilac' as const,
    label: 'AI · Skeptic',
    blurb: 'Pushes back when a claim goes too far',
  },
];

export const member = (patch: Partial<Member> = {}): Member => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'member',
  room,
  role: 'member',
  hasModerator: false,
  inhabitants,
  general: {
    discussionId: id(5),
    kind: 'general',
    title: 'General',
    pinned: false,
    lastActivityAt: '2026-10-24T08:00:00.000Z',
    replyCount: 0,
  },
  discussions: [],
  canPost: true,
  you: { aiLevel: 'lively', notify: 'mentions', keepOut: false, noticeSeenAt: '2026-10-24T08:00:00.000Z' },
  here: { faces: [face(10, 'Ravi', true)] },
  memberTotal: 24,
  sky: { lit: 3, of: 7 as const, state: 'forming' as const, finished: 0 },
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
  lastMessageAt: new Date().toISOString(),
  ...patch,
});

export const roomState = (patch: Partial<RoomState> = {}): RoomState => ({
  phase: 'member',
  view: undefined,
  offline: false,
  working: false,
  refused: false,
  ...patch,
});

export const row = (n: number, patch: Partial<RoomChannelRow> = {}): RoomChannelRow => ({
  discussionId: id(n),
  kind: 'topic',
  title: `Thread ${String(n)}`,
  isNew: false,
  lastActivityAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  ...patch,
});

/** The list of V5_P02: a live Watch together, the channels, the threads. */
export const channelsReady = (patch: Partial<RoomChannelsReady> = {}): RoomChannelsReady => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'ready',
  roomId: room.roomId,
  channels: [
    row(5, { kind: 'general', title: 'General' }),
    row(20, { kind: 'feed', title: 'Feed', isNew: true, lastReplyBy: { name: 'Nova', ai: true } }),
    row(21, { kind: 'pinned', title: 'telescopes', replyCount: 4 }),
  ],
  threads: {
    rows: [
      row(30, {
        kind: 'scroll',
        title: 'How Stars Age, Branch, and End',
        isNew: true,
        replyCount: 6,
        lastReplyBy: { name: 'Kenji', ai: false },
        root: {
          status: 'available',
          target: { assetId: id(40), assetRevision: 1 },
          metadata: { kind: 'scroll', title: 'How Stars Age', summary: '', language: 'en' },
        },
      }),
      row(31, { kind: 'question', title: 'How do they weigh a star?', waiting: true, replyCount: 0 }),
      row(32, {
        kind: 'debate',
        title: 'Is the Sun an average star?',
        closesAt: new Date(Date.now() + 2 * 86_400_000 - 60_000).toISOString(),
      }),
    ],
    total: 9,
  },
  ...patch,
});

export const channelsState = (patch: Partial<RoomChannelsState> = {}): RoomChannelsState => ({
  phase: 'ready',
  view: channelsReady(),
  offline: false,
  ...patch,
});

export const membersReady = (patch: Partial<RoomMembersReady> = {}): RoomMembersReady => ({
  version: 'rooms.v1',
  readId: id(9),
  scope: { accountId: id(2), privacyEpoch: 1 },
  status: 'ready',
  roomId: room.roomId,
  here: [face(10, 'Ravi', true), face(11, 'Lena')],
  notHere: [
    { person: person(12, 'Omar'), lastHere: { kind: 'last_night' } },
    { person: person(13, 'Kenji'), lastHere: { kind: 'days', days: 2 } },
  ],
  residents: inhabitants,
  memberCount: 5,
  ...patch,
});

export const membersState = (patch: Partial<RoomMembersState> = {}): RoomMembersState => ({
  phase: 'ready',
  view: membersReady(),
  offline: false,
  ...patch,
});

/** What the room's layout hands the screens inside it, with controllers that only record what they were asked. */
export function workspaceValue(
  patch: {
    readonly view?: Member;
    readonly panes?: boolean;
    readonly controller?: Partial<RoomController>;
    readonly channels?: RoomChannelsState;
    readonly members?: RoomMembersState;
    readonly state?: Partial<RoomState>;
  } = {},
): RoomWorkspaceValue & {
  readonly channelsController: { load: jest.Mock; markRead: jest.Mock };
} {
  const channelsController = { load: jest.fn(), markRead: jest.fn(() => Promise.resolve()) };
  return {
    controller: {
      leave: jest.fn(),
      moderate: jest.fn(),
      startDiscussion: jest.fn(),
      setPreferences: jest.fn(),
      setQuestionNotice: jest.fn(),
      leaveQuestion: jest.fn(),
      dismissAway: jest.fn(),
      ...patch.controller,
    } as unknown as RoomController,
    state: roomState({ view: patch.view ?? member(), ...patch.state }),
    panes: patch.panes ?? false,
    watchSheet: { open: false, setOpen: jest.fn() },
    channels: {
      controller: channelsController as unknown as RoomChannelsController,
      state: patch.channels ?? channelsState(),
    },
    members: {
      controller: { load: jest.fn() } as unknown as RoomMembersController,
      state: patch.members ?? membersState(),
    },
    channelsController,
  };
}

/** The look of the fixture private room: what `PRIVATE_ROOM_LOOKS[0]` is, as a kit a room view carries. */
const privateKit = {
  version: 'station-kit.v1' as const,
  palette: { ground: 'plum' as const, accent: 'lilac' as const, ink: 'cream' as const },
  emblem: { frame: 'circle' as const, glyph: 'ringed-planet' as const },
  motif: 'constellation' as const,
  motion: 'twinkle' as const,
  cast: { explainer: 'star' as const, skeptic: 'hourglass' as const },
};
export const privateRoom = {
  roomId: id(3),
  name: 'Sunday physics gang',
  kind: 'private' as const,
  description: 'A private room for friends.',
  joinRule: 'invite_only' as const,
  status: 'open' as const,
  identity: { kit: privateKit },
};
/** Mira made the room. */
export const mira = person(30, 'Mira');

/**
 * A private room as its maker sees it (`as: 'maker'`, Mira) or as another member does (`as: 'member'`, Ravi): no topic, no residents,
 * no limits, and the maker and the invitation setting the server tells every member.
 */
export function privateMember(as: 'maker' | 'member' = 'maker', patch: Partial<Member> = {}): Member {
  const { limits: _noAi, ...base } = member();
  const maker = as === 'maker';
  return {
    ...base,
    room: privateRoom,
    inhabitants: [],
    you: {
      aiLevel: 'off',
      notify: 'mentions',
      keepOut: false,
      noticeSeenAt: '2026-10-24T08:00:00.000Z',
      ...(maker ? { isMaker: true as const } : {}),
    },
    here: { faces: [maker ? face(30, 'Mira', true) : face(10, 'Ravi', true)] },
    memberTotal: 3,
    maker: mira,
    invitesOpen: true,
    ...patch,
  };
}

/** The people of the fixture private room: Mira (the maker), Ravi and Asha. `viewer` is who is reading. */
export const privateMembers = (viewer: 'maker' | 'member' = 'maker'): RoomMembersState =>
  membersState({
    view: membersReady({
      roomId: privateRoom.roomId,
      here:
        viewer === 'maker' ? [face(30, 'Mira', true), face(10, 'Ravi')] : [face(10, 'Ravi', true), face(30, 'Mira')],
      notHere: [{ person: person(11, 'Asha'), lastHere: { kind: 'last_night' } }],
      residents: [],
      memberCount: 3,
    }),
  });

/** The room's people as the menu is handed them, with a controller that only records that it was asked to read again. */
export const membersHandle = (state: RoomMembersState) => ({
  controller: { load: jest.fn() } as unknown as RoomMembersController & { load: jest.Mock },
  state,
});

/** An engine room as a member reads it (V6_P03): made by the matchmaker for five readers, with its residents. */
export const engineRoom = {
  roomId: id(4),
  name: 'Black Hole Hours',
  kind: 'engine' as const,
  description: 'For five people who keep reading about black holes and how stars die.',
  topic: { kind: 'planet' as const, id: 'black-holes', label: 'Black holes' },
  joinRule: 'invite_only' as const,
  status: 'open' as const,
  identity: { kit: privateKit },
};
export const engineMember = (patch: Partial<Member> = {}): Member => ({
  ...member(),
  room: engineRoom,
  madeFor: 5,
  memberTotal: 3,
  ...patch,
});
