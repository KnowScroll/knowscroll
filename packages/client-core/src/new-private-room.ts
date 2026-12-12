import { ROOM_PRIVATE_MEMBERS_DEFAULT, type RoomKitDraft } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { apiProblem } from './api-client';
import { readFriendChoices, type FriendChoices } from './friend-choices';
import { PRIVATE_ROOM_LOOKS } from './private-room-looks';
import { roomListKey } from './room';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;
const NAME_LIMIT = 80;
/**
 * The most friends the sheet lets a person tick: a private room holds `ROOM_PRIVATE_MEMBERS_DEFAULT` people, the maker among them. A world that
 * allows more is reached by inviting later; a world that allows fewer refuses the room, and the sheet says it could not be made.
 */
export const NEW_PRIVATE_ROOM_FRIENDS_MAX = ROOM_PRIVATE_MEMBERS_DEFAULT - 1;

export type NewPrivateRoomStatus =
  | { readonly status: 'idle' }
  | { readonly status: 'creating' }
  /** "Made" is shown only after the server's receipt. */
  | { readonly status: 'created'; readonly roomId: string }
  /** No answer: the identical command is kept, so Retry cannot make a second room. */
  | { readonly status: 'unconfirmed' }
  /** The person has made every private room they may; a deleted one frees a place. */
  | { readonly status: 'limit' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'failed' };

export interface NewPrivateRoomState {
  readonly friends: { readonly status: 'loading' | 'ready' | 'failed' } & FriendChoices;
  /** Chosen friends, by public person ID, in the order they were chosen. */
  readonly selected: readonly string[];
  readonly name: string;
  readonly look: RoomKitDraft;
  readonly create: NewPrivateRoomStatus;
}

export interface NewPrivateRoom {
  readonly getState: () => NewPrivateRoomState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly loadFriends: () => Promise<void>;
  /** Ticks or unticks a friend; locked while the outcome is known or unknown. */
  readonly toggle: (personId: string) => void;
  readonly setName: (name: string) => void;
  readonly setLook: (look: RoomKitDraft) => void;
  /** Makes the room; calling it again after an unknown outcome retries the same command. A name of only spaces makes nothing. */
  readonly create: () => Promise<void>;
}

export interface NewPrivateRoomOptions {
  readonly scope: AccountScope;
  readonly newId: () => string;
}

/**
 * The state behind "New private room" (V6_P09): a name, a look, the friends to invite and the one create command. Choosing friends
 * tells nobody anything; they are invited only when the room is made, and join when they answer. The command's ID is minted once
 * per intent (the same name, look and friends) and reused by every retry, so a retry after an unknown outcome returns the same room.
 */
export function createNewPrivateRoom(options: NewPrivateRoomOptions): NewPrivateRoom {
  const { scope, newId } = options;
  const listeners = new Set<() => void>();
  let state: NewPrivateRoomState = {
    friends: { status: 'loading', items: [], recentCount: 0 },
    selected: [],
    name: '',
    look: PRIVATE_ROOM_LOOKS[0]!.kit,
    create: { status: 'idle' },
  };
  let intent: { readonly commandId: string; readonly body: string } | undefined;

  function publish(patch: Partial<NewPrivateRoomState>): void {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }
  const locked = () => ['creating', 'unconfirmed', 'created'].includes(state.create.status);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async loadFriends() {
      try {
        publish({ friends: { ...state.friends, status: 'loading' } });
        publish({ friends: { status: 'ready', ...(await readFriendChoices(scope, newId)) } });
      } catch (error) {
        if (talkFailure(error) !== 'ended') publish({ friends: { status: 'failed', items: [], recentCount: 0 } });
      }
    },
    toggle(personId) {
      if (locked()) return;
      if (state.selected.includes(personId)) publish({ selected: state.selected.filter((id) => id !== personId) });
      else if (state.selected.length < NEW_PRIVATE_ROOM_FRIENDS_MAX)
        publish({ selected: [...state.selected, personId] });
    },
    setName(name) {
      if (!locked()) publish({ name: name.slice(0, NAME_LIMIT) });
    },
    setLook(look) {
      if (!locked()) publish({ look });
    },
    async create() {
      const name = state.name.trim();
      if (name === '' || state.create.status === 'creating' || state.create.status === 'created') return;
      const friendPersonIds = [...state.selected];
      const body = JSON.stringify([name, state.look, friendPersonIds]);
      // A different choice is a different intent; the same choice after an unknown outcome is the same command.
      if (intent?.body !== body) intent = { commandId: newId(), body };
      publish({ create: { status: 'creating' } });
      try {
        const made = await scope.api.rooms.createPrivate({
          version: VERSION,
          commandId: intent.commandId,
          name,
          look: state.look,
          friendPersonIds,
        });
        intent = undefined;
        publish({ create: { status: 'created', roomId: made.roomId } });
        // Talk's list shows the new room as soon as the person is back there.
        void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      } catch (error) {
        const kind = talkFailure(error);
        if (kind === 'ended') return;
        // A refusal is a definite no, so the next try is a new command. Anything else may have been stored, so the same command stays.
        const limit = apiProblem(error)?.code === 'UNPROCESSABLE_REQUEST';
        if (kind === 'unavailable' || limit) intent = undefined;
        publish({
          create: {
            status: limit
              ? 'limit'
              : kind === 'unavailable'
                ? 'unavailable'
                : kind === 'offline'
                  ? 'unconfirmed'
                  : 'failed',
          },
        });
      }
    },
  };
}
