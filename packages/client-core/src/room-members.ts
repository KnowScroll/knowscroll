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
