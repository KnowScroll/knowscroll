import type {
  NewDebate,
  QuestionAsked,
  RoomAiLevel,
  RoomKitDraft,
  RoomListItem,
  RoomNotify,
  RoomReports,
  RoomStation,
  RoomTopicItem,
  RoomTopicSort,
  RoomTopicTag,
  RoomView,
} from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { TALK_QUERY_KEY } from './account-scope-socket';
import { makeRoomLink, type MadeRoomLink } from './room-link-make';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

/** The person's rooms under Talk's key, so a hint on their inbox, a focus and a reconnect read them again with the rest of Talk. */
export const roomListKey = (scope: AccountScope): readonly (string | number)[] =>
  scope.queryKey(TALK_QUERY_KEY, 'rooms');

/** The rooms the person belongs to or is invited to (for Talk). A failed request throws; `talkFailure` classifies it. */
export async function readRoomList(scope: AccountScope, newId: () => string): Promise<readonly RoomListItem[]> {
  const list = await scope.api.rooms.list({ version: VERSION, readId: newId() });
  return list.items;
}

/**
 * The room stations of the person's own map (U01, U02), each beside the place of its topic. A failed
 * request throws; `talkFailure` classifies it. A person with no map has none.
 */
export async function readRoomStations(scope: AccountScope, newId: () => string): Promise<readonly RoomStation[]> {
  const answer = await scope.api.rooms.stations({ version: VERSION, readId: newId() });
  return answer.stations;
}

/**
 * The reports on this room's messages, for a moderator (D-055): which message, why and how often. Never who
 * sent them or what they wrote. A failed request throws; `talkFailure` classifies it, and a person who is not
 * a moderator of the room gets the same refusal as a room that is not there.
 */
export async function readRoomReports(
  scope: AccountScope,
  newId: () => string,
  roomId: string,
): Promise<RoomReports['reports']> {
  const answer = await scope.api.rooms.reports({ version: VERSION, readId: newId(), roomId });
  return answer.reports;
}

/**
 * The room's topics as a forum list (R3 B2): pinned first, then Hot, New or Unanswered, optionally one tag. A failed
 * request throws; `talkFailure` classifies it. Only a member reads it.
 */
export async function readRoomTopics(
  scope: AccountScope,
  newId: () => string,
  roomId: string,
  query: { readonly sort: RoomTopicSort; readonly tag?: RoomTopicTag },
): Promise<readonly RoomTopicItem[]> {
  const answer = await scope.api.rooms.topics({
    version: VERSION,
    readId: newId(),
    roomId,
    sort: query.sort,
    ...(query.tag === undefined ? {} : { tag: query.tag }),
  });
  if (answer.status !== 'ready') throw new Error('ROOM_TOPICS_UNAVAILABLE');
  return answer.topics;
}

export type StartDiscussion =
  | {
      readonly kind: 'topic';
      readonly title: string;
      readonly tag?: RoomTopicTag;
      /** Two sides and a close time: required with the tag `debate`, refused with any other (D-176). */
      readonly debate?: NewDebate;
    }
  | { readonly kind: 'content'; readonly root: { readonly assetId: string; readonly assetRevision: number } }
  | {
      readonly kind: 'message';
      readonly discussionId: string;
      readonly messageId: string;
      readonly title?: string;
      readonly tag?: RoomTopicTag;
    };

export type ModerateAction = { readonly kind: 'pause' } | { readonly kind: 'resume' };

/** What a member changes about themselves in a room; each field on its own. */
export interface RoomPreferencesChange {
  readonly aiLevel?: RoomAiLevel;
  readonly keepOut?: boolean;
  /** What they are told about the room inside the app. */
  readonly notify?: RoomNotify;
  /** The AI notice was read. */
  readonly noticeSeen?: true;
}

export interface RoomState {
  /**
   * `preview`: the person is not a member (the view says what holds them back, if anything).
   * `unavailable`: no such room as far as this person can tell; the screen says so without saying why.
   */
  readonly phase: 'loading' | 'preview' | 'member' | 'unavailable' | 'failed';
  /** The last answer the server gave, preview or member. */
  readonly view: Exclude<RoomView, { status: 'unavailable' }> | undefined;
  /** The last read did not arrive; what is shown may be out of date. */
  readonly offline: boolean;
  /** A command (join, leave, start, moderate) is in flight. */
  readonly working: boolean;
  /** The last command the server refused, so the screen can say it plainly; cleared by the next one. */
  readonly refused: boolean;
}

export interface RoomController {
  readonly getState: () => RoomState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the room afresh: a preview for an outsider, the discussions for a member. */
  readonly load: () => Promise<void>;
  /** Joins the room. Returns whether the server accepted it; the room is read again either way. */
  readonly join: () => Promise<boolean>;
  readonly leave: () => Promise<boolean>;
  /** A moderator pauses or resumes the room. */
  readonly moderate: (action: ModerateAction) => Promise<boolean>;
  /** Starts a discussion and returns its ID; `undefined` when the server refused or could not be reached. */
  readonly startDiscussion: (start: StartDiscussion) => Promise<string | undefined>;
  /** A member invites a friend by their public person ID. */
  readonly invite: (friendPersonId: string) => Promise<boolean>;
  /**
   * The maker of a private room renames it. The room and Talk's list are read again, so the header and the row change. Returns
   * whether the server accepted it.
   */
  readonly rename: (name: string) => Promise<boolean>;
  /** The maker changes a private room's look; the room and Talk's list are read again. Returns whether it was accepted. */
  readonly setLook: (look: RoomKitDraft) => Promise<boolean>;
  /** The maker turns invitations by other members on or off; the view shows the new setting as soon as it is accepted. */
  readonly setInvitesOpen: (open: boolean) => Promise<boolean>;
  /** The maker removes a person from a private room; the room is read again. Returns whether it was accepted. */
  readonly removeMember: (personId: string) => Promise<boolean>;
  /**
   * Makes the member's invite link, replacing their own earlier one, and reads the room again so the view says when it ends. The
   * secret is only in the answer: the room shows it once, and nothing here keeps it.
   */
  readonly createLink: () => Promise<MadeRoomLink>;
  /**
   * Stops links: the maker stops every link of the room, any other member their own. The room is read again. Returns whether it was
   * accepted.
   */
  readonly stopLinks: () => Promise<boolean>;
  /**
   * The maker deletes a private room for everyone. Talk's list is read again; the room is not (it is gone). Returns whether it was
   * accepted.
   */
  readonly deleteRoom: () => Promise<boolean>;
  /**
   * Changes the member's own AI level, keep-out choice, notifications or notice mark. The room's own settings in the view change
   * as soon as the server accepts it, and Talk's room list is read again. Returns whether it was accepted.
   */
  readonly setPreferences: (change: RoomPreferencesChange) => Promise<boolean>;
  /**
   * Tells the room this device has it open (renews the lease that shows the member's face) or has closed it. Never
   * changes what the screen shows and never reports a failure: a missed beat only lets the lease lapse.
   */
  readonly setPresence: (state: 'here' | 'away') => Promise<void>;
  /** The member has read their "while you were away": it is not shown again. Returns whether the server accepted it. */
  readonly dismissAway: () => Promise<boolean>;
  /**
   * Leaves a question for the next person (R3 F): a topic that stays open until a person answers. Returns its discussion and
   * whether a resident was asked, or `undefined` when the server refused or could not be reached; the room is read again.
   */
  readonly leaveQuestion: (question: QuestionToLeave) => Promise<QuestionLeft | undefined>;
  /** The asker's own switch for being told when a person answers a question, and their acknowledgement of an answer. */
  readonly setQuestionNotice: (discussionId: string, change: QuestionNoticeChange) => Promise<boolean>;
}

/** What a member types when they leave a question: the words, whether a resident answers now and whether to be told. */
export interface QuestionToLeave {
  readonly text: string;
  readonly askNow: boolean;
  readonly notify: boolean;
}
export interface QuestionLeft {
  readonly discussionId: string;
  readonly asked: QuestionAsked;
}
export type QuestionNoticeChange = { readonly notify: boolean } | { readonly noticed: true };

export interface RoomOptions {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly newId: () => string;
}

const initial: RoomState = { phase: 'loading', view: undefined, offline: false, working: false, refused: false };

/**
 * One room's client state. The server owns membership, the discussions and what the person may do;
 * this keeps the last answer and the commands in flight. Each intent keeps its command ID until the
 * server answers, so a retry after an unknown outcome is the same command and never joins, starts or
 * invites twice.
 */
export function createRoom(options: RoomOptions): RoomController {
  const { scope, roomId, newId } = options;
  const listeners = new Set<() => void>();
  const intents = new Map<string, string>();
  let state = initial;

  const publish = (patch: Partial<RoomState>): void => {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  const failed = (error: unknown): void => {
    const kind = talkFailure(error);
    if (kind === 'ended') return;
    if (kind === 'unavailable') publish({ phase: 'unavailable' });
    else if (state.phase === 'loading') publish({ phase: 'failed', offline: kind === 'offline' });
    else publish({ offline: true });
  };

  async function load(): Promise<void> {
    try {
      const view = await scope.api.rooms.read({ version: VERSION, readId: newId(), roomId });
      if (view.status === 'unavailable') publish({ phase: 'unavailable', view: undefined, offline: false });
      else publish({ phase: view.status, view, offline: false });
    } catch (error) {
      failed(error);
    }
  }

  /** Runs one command under the intent's command ID; a definitive answer retires the ID, an unknown one keeps it. */
  async function command<T>(intent: string, run: (commandId: string) => Promise<T>): Promise<T | undefined> {
    if (state.working) return undefined;
    publish({ working: true, refused: false });
    const commandId = intents.get(intent) ?? newId();
    intents.set(intent, commandId);
    try {
      const accepted = await run(commandId);
      intents.delete(intent);
      publish({ working: false });
      return accepted;
    } catch (error) {
      const kind = talkFailure(error);
      publish({ working: false });
      if (kind === 'ended') return undefined;
      if (kind !== 'offline') intents.delete(intent);
      if (kind === 'offline') publish({ offline: true });
      else publish({ refused: true });
      // A refusal means the room changed meanwhile; reading says how.
      if (kind !== 'offline') await load();
      return undefined;
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load,
    async join() {
      const accepted = await command('join', (commandId) =>
        scope.api.rooms.join({ version: VERSION, commandId, roomId }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async leave() {
      const accepted = await command('leave', (commandId) =>
        scope.api.rooms.leave({ version: VERSION, commandId, roomId }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async moderate(action) {
      const accepted = await command(`moderate:${action.kind}`, (commandId) =>
        scope.api.rooms.moderate({ version: VERSION, commandId, roomId, action }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async startDiscussion(start) {
      const created = await command(`start:${JSON.stringify(start)}`, (commandId) =>
        scope.api.rooms.createDiscussion({ version: VERSION, commandId, roomId, start }),
      );
      if (created !== undefined) await load();
      return created?.discussionId;
    },
    async invite(friendPersonId) {
      const accepted = await command(`invite:${friendPersonId}`, (commandId) =>
        scope.api.rooms.invite({ version: VERSION, commandId, roomId, friendPersonId }),
      );
      return accepted !== undefined;
    },
    async rename(name) {
      const accepted = await command(`rename:${name}`, (commandId) =>
        scope.api.rooms.rename({ version: VERSION, commandId, roomId, name }),
      );
      if (accepted === undefined) return false;
      void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      await load();
      return true;
    },
    async setLook(look) {
      const accepted = await command(`look:${JSON.stringify(look)}`, (commandId) =>
        scope.api.rooms.setLook({ version: VERSION, commandId, roomId, look }),
      );
      if (accepted === undefined) return false;
      void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      await load();
      return true;
    },
    async setInvitesOpen(open) {
      const accepted = await command(`invites-open:${String(open)}`, (commandId) =>
        scope.api.rooms.setInvitesOpen({ version: VERSION, commandId, roomId, open }),
      );
      if (accepted === undefined) return false;
      if (state.view?.status === 'member') publish({ view: { ...state.view, invitesOpen: accepted.open } });
      return true;
    },
    async removeMember(personId) {
      const accepted = await command(`remove:${personId}`, (commandId) =>
        scope.api.rooms.removeMember({ version: VERSION, commandId, roomId, personId }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async createLink() {
      if (state.working) return { status: 'failed' };
      publish({ working: true, refused: false });
      const made = await makeRoomLink(scope, newId, roomId);
      publish({ working: false });
      if (made.status === 'made') await load();
      return made;
    },
    async stopLinks() {
      const accepted = await command('stop-links', (commandId) =>
        scope.api.rooms.revokeLink({ version: VERSION, commandId, roomId }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async deleteRoom() {
      const accepted = await command('delete', (commandId) =>
        scope.api.rooms.deleteRoom({ version: VERSION, commandId, roomId }),
      );
      if (accepted === undefined) return false;
      void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      return true;
    },
    async setPreferences(change) {
      const accepted = await command(`preferences:${JSON.stringify(change)}`, (commandId) =>
        scope.api.rooms.preferences({ version: VERSION, commandId, roomId, ...change }),
      );
      if (accepted === undefined) return false;
      if (state.view?.status === 'member') {
        // The answer is the member's settings; their link is not one, so the view's own is kept.
        const { link } = state.view.you;
        publish({ view: { ...state.view, you: { ...accepted.you, ...(link === undefined ? {} : { link }) } } });
      }
      // Talk's room row shows the Notifications setting too (a muted mark, an unread count): read the list again.
      void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      return true;
    },
    async leaveQuestion(question) {
      const left = await command(`question:${JSON.stringify(question)}`, (commandId) =>
        scope.api.rooms.leaveQuestion({ version: VERSION, commandId, roomId, ...question }),
      );
      if (left !== undefined) await load();
      return left === undefined ? undefined : { discussionId: left.discussionId, asked: left.asked };
    },
    async setQuestionNotice(discussionId, change) {
      const accepted = await command(`notice:${discussionId}:${JSON.stringify(change)}`, (commandId) =>
        scope.api.rooms.questionNotice({ version: VERSION, commandId, roomId, discussionId, ...change }),
      );
      if (accepted !== undefined) await load();
      return accepted !== undefined;
    },
    async dismissAway() {
      const accepted = await command('dismiss-away', (commandId) =>
        scope.api.rooms.dismissAway({ version: VERSION, commandId, roomId }),
      );
      if (accepted !== undefined && state.view?.status === 'member') {
        const { away: _read, ...rest } = state.view;
        publish({ view: rest });
      }
      return accepted !== undefined;
    },
    async setPresence(presence) {
      try {
        await scope.api.rooms.presence({ version: VERSION, roomId, state: presence });
      } catch {
        // A beat that did not arrive costs nothing: the lease lapses by itself and the next beat renews it.
      }
    },
  };
}
