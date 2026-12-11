import type { RoomLinkPreview } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { roomListKey } from './room';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

/** What a link shows its holder: the room's name and look, who made the link, up to three faces and how many are inside. */
export type RoomLinkCard = Extract<RoomLinkPreview, { status: 'available' }>;

/** Why a real link did not let its holder in. `unavailable` says no more than that: not why, and not which room. */
export type RoomLinkRefusal = 'expired' | 'turned_off' | 'full' | 'unavailable';

export interface RoomLinkPageState {
  /** What the link shows. `unavailable` is every link that cannot be used, and says nothing of why. */
  readonly preview:
    | { readonly status: 'loading' }
    | { readonly status: 'ready'; readonly link: RoomLinkCard }
    | { readonly status: 'unavailable' }
    | { readonly status: 'failed' };
  readonly join:
    | { readonly status: 'idle' }
    | { readonly status: 'joining' }
    | { readonly status: 'joined'; readonly roomId: string }
    | { readonly status: 'refused'; readonly reason: RoomLinkRefusal }
    /** No answer: the same command is kept, so trying again cannot join twice. */
    | { readonly status: 'unconfirmed' }
    | { readonly status: 'failed' };
}

export interface RoomLinkPage {
  readonly getState: () => RoomLinkPageState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads what the link shows. Joins nobody. */
  readonly load: () => Promise<void>;
  /** Joins the room. Calling it again after an unknown outcome retries the same command. */
  readonly join: () => Promise<void>;
}

export interface RoomLinkPageOptions {
  readonly scope: AccountScope;
  readonly newId: () => string;
  /** The secret from the link. It lives in this page's closure for as long as the page does and is in no state. */
  readonly token: string;
}

const REFUSALS = { link_expired: 'expired', link_revoked: 'turned_off', room_full: 'full' } as const;

/**
 * The state behind the page a room link opens (V6_P11): read what the link shows, then join when the person says so. Opening a link
 * joins nobody and sends nothing. Joining may also send the person who made the link a friend request, which the server decides and
 * this page neither asks for nor learns about.
 */
export function createRoomLinkPage(options: RoomLinkPageOptions): RoomLinkPage {
  const { scope, newId, token } = options;
  const listeners = new Set<() => void>();
  let state: RoomLinkPageState = { preview: { status: 'loading' }, join: { status: 'idle' } };
  let joinCommandId: string | undefined;

  const publish = (patch: Partial<RoomLinkPageState>): void => {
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
        const answer = await scope.api.rooms.resolveLink({ version: VERSION, readId: newId(), token });
        publish({
          preview: answer.status === 'available' ? { status: 'ready', link: answer } : { status: 'unavailable' },
        });
      } catch (error) {
        const kind = talkFailure(error);
        if (kind === 'ended') return;
        publish({ preview: kind === 'unavailable' ? { status: 'unavailable' } : { status: 'failed' } });
      }
    },
    async join() {
      if (state.join.status === 'joining' || state.join.status === 'joined') return;
      joinCommandId ??= newId();
      publish({ join: { status: 'joining' } });
      try {
        const answer = await scope.api.rooms.joinByLink({ version: VERSION, commandId: joinCommandId, token });
        joinCommandId = undefined;
        if (answer.outcome === 'refused') {
          publish({ join: { status: 'refused', reason: REFUSALS[answer.reason] } });
          return;
        }
        publish({ join: { status: 'joined', roomId: answer.roomId } });
        // Talk's list shows the room as soon as the person is back there.
        void scope.queryClient.invalidateQueries({ queryKey: roomListKey(scope) });
      } catch (error) {
        const kind = talkFailure(error);
        if (kind === 'ended') return;
        // A refusal is a definite no; anything else may have been stored, so the same command stays for the next try.
        if (kind !== 'offline') joinCommandId = undefined;
        publish({
          join:
            kind === 'unavailable'
              ? { status: 'refused', reason: 'unavailable' }
              : { status: kind === 'offline' ? 'unconfirmed' : 'failed' },
        });
      }
    },
  };
}
