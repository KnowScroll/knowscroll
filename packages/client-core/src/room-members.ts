import type { PublicPersonRef, RoomLastHere, RoomMembers } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

export type RoomMembersReady = Extract<RoomMembers, { status: 'ready' }>;

/**
 * How long ago a member was last here, in the coarse step the server chose ("here last night"). The server never sends a time, so
 * none can be shown. A member who never opened the room has no line.
 */
export function lastHereWords(lastHere: RoomLastHere | undefined): string | undefined {
  if (lastHere === undefined) return undefined;
  switch (lastHere.kind) {
    case 'today_hours':
      return `here ${String(lastHere.hours)} h ago`;
    case 'last_night':
      return 'here last night';
    case 'days':
      return lastHere.days === 1 ? 'here yesterday' : `here ${String(lastHere.days)} days ago`;
    case 'weeks':
      return lastHere.weeks === 1 ? 'here last week' : `here ${String(lastHere.weeks)} weeks ago`;
    case 'long_ago':
      return 'here a while ago';
  }
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAY_MS = 86_400_000;

/**
 * When a member joined an engine room, as coarse as the panel says it (V6_P07): "joined today", "joined yesterday", a weekday up to
 * six days back ("joined Tuesday"), then a date ("joined 5 Dec", with the year when it is not this one). Days are the reader's own,
 * so "yesterday" is their yesterday. A room that does not say, or a time that is not one, has no line.
 */
export function joinedWords(joinedAt: string | undefined, now: Date): string | undefined {
  if (joinedAt === undefined) return undefined;
  const joined = new Date(joinedAt);
  if (Number.isNaN(joined.getTime())) return undefined;
  const dayOf = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const daysAgo = Math.round((dayOf(now) - dayOf(joined)) / DAY_MS);
  if (daysAgo <= 0) return 'joined today';
  if (daysAgo === 1) return 'joined yesterday';
  if (daysAgo <= 6) return `joined ${WEEKDAYS[joined.getDay()]!}`;
  const date = `${String(joined.getDate())} ${MONTHS[joined.getMonth()]!}`;
  return joined.getFullYear() === now.getFullYear()
    ? `joined ${date}`
    : `joined ${date} ${String(joined.getFullYear())}`;
}

/**
 * The current members who are not here now: the mention picker's "In this room". A room too big to list its members (the server
 * leaves `notHere` out) offers nobody here, and the people in sight in the conversation stay plain words.
 */
export function peopleNotHere(view: RoomMembersReady | undefined): readonly PublicPersonRef[] {
  return (view?.notHere ?? []).map((entry) => entry.person);
}

export interface RoomMembersState {
  readonly phase: 'loading' | 'ready' | 'unavailable' | 'failed';
  readonly view: RoomMembersReady | undefined;
  /** The last read did not arrive; what is shown may be out of date. */
  readonly offline: boolean;
}

export interface RoomMembersController {
  readonly getState: () => RoomMembersState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the people again. */
  readonly load: () => Promise<void>;
}

export interface RoomMembersOptions {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly newId: () => string;
}

const initial: RoomMembersState = { phase: 'loading', view: undefined, offline: false };

/**
 * One room's people for a member: who has it open now, the other members with a coarse last-here and the residents. A read changes
 * nothing and tells nobody. The controller stops answering when its account scope ends and keeps nothing outside the scope.
 */
export function createRoomMembers(options: RoomMembersOptions): RoomMembersController {
  const { scope, roomId, newId } = options;
  const listeners = new Set<() => void>();
  let state = initial;
  const publish = (patch: Partial<RoomMembersState>): void => {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async load() {
      try {
        const answer = await scope.api.rooms.people({ version: VERSION, readId: newId(), roomId });
        if (answer.status === 'unavailable') publish({ phase: 'unavailable', view: undefined, offline: false });
        else publish({ phase: 'ready', view: answer, offline: false });
      } catch (error) {
        const failure = talkFailure(error);
        if (failure === 'ended') return;
        if (failure === 'unavailable') publish({ phase: 'unavailable', view: undefined, offline: false });
        else if (state.phase === 'loading') publish({ phase: 'failed', offline: failure === 'offline' });
        else publish({ offline: true });
      }
    },
  };
}
