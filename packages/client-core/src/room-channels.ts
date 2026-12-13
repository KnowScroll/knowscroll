import type { RoomChannelRow, RoomChannels } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

export type RoomChannelsReady = Extract<RoomChannels, { status: 'ready' }>;

// --- The words under a row (pure) -----------------------------------------------------------

/** How long ago, in the few characters a row's small line has room for: "now", "12 min", "3 h", "2 d". */
export function shortAgo(ageMs: number): string {
  const minutes = Math.floor(Math.max(0, ageMs) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${String(hours)} h`;
  return `${String(Math.floor(hours / 24))} d`;
}

const repliesWords = (count: number): string =>
  count === 0 ? 'no replies yet' : count === 1 ? '1 reply' : `${String(count)} replies`;

/** When a debate that is open closes: "closes in 5 h", "closes in 2 days"; a debate past its time says nothing of it. */
function closesWords(closesAt: string, now: Date): string | undefined {
  const left = new Date(closesAt).getTime() - now.getTime();
  if (left <= 0) return undefined;
  const hours = Math.ceil(left / 3_600_000);
  if (hours < 24) return `closes in ${String(hours)} h`;
  const days = Math.round(left / 86_400_000);
  return `closes in ${String(days)} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * The one small line under a row's name (V5_P02): what the row is and one fact about it. It is built only from the row's own
 * structured fields, never from anyone's words, so a row cannot carry prose. General has no line.
 */
export function channelLine(row: RoomChannelRow, now: Date): string | undefined {
  const replies = repliesWords(row.replyCount ?? 0);
  switch (row.kind) {
    case 'general':
      return undefined;
    case 'feed': {
      const ago = shortAgo(now.getTime() - new Date(row.lastActivityAt).getTime());
      if (row.lastReplyBy === undefined) return `last post · ${ago}`;
      return `${row.lastReplyBy.name} ${row.lastReplyBy.ai ? 'posted a find' : 'posted'} · ${ago}`;
    }
    case 'pinned':
      return row.replyCount === undefined || row.replyCount === 0 ? 'pinned' : `pinned · ${replies}`;
    case 'scroll': {
      const metadata =
        row.root?.status === 'available'
          ? row.root.metadata
          : row.root?.status === 'corrected'
            ? row.root.current.metadata
            : undefined;
      const parts = [
        metadata === undefined ? 'thread' : metadata.kind === 'reel' ? 'Reel' : 'Scroll',
        replies,
        row.lastReplyBy === undefined ? undefined : `${row.lastReplyBy.name} last`,
      ];
      return parts.filter((part): part is string => part !== undefined).join(' · ');
    }
    case 'question':
      return row.waiting === true ? 'question · waiting for an answer' : `question · ${replies}`;
    case 'debate': {
      const closes = row.closesAt === undefined ? undefined : closesWords(row.closesAt, now);
      return `debate · ${closes ?? replies}`;
    }
    case 'topic':
      return replies;
  }
}

// --- The list on the client -----------------------------------------------------------------

export interface RoomChannelsState {
  readonly phase: 'loading' | 'ready' | 'unavailable' | 'failed';
  /** The last answer. Its dots already take the person's own reading into account. */
  readonly view: RoomChannelsReady | undefined;
  /** The last read did not arrive; what is shown may be out of date. */
  readonly offline: boolean;
}

export interface RoomChannelsController {
  readonly getState: () => RoomChannelsState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the list again. */
  readonly load: () => Promise<void>;
  /**
   * The person is looking at a discussion up to this message. The dot of its row goes at once, then the server is told, so the
   * dot stays away for as long as the mark is on its way and across a read that started before it landed. A place already
   * sent (or an older one) is not sent again; one the server never got is tried again the next time the channel is shown.
   * Never reports a failure: a mark that did not arrive costs a dot that comes back.
   */
  readonly markRead: (discussionId: string, throughSequence: number) => Promise<void>;
}

export interface RoomChannelsOptions {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly newId: () => string;
}

const initial: RoomChannelsState = { phase: 'loading', view: undefined, offline: false };

/**
 * One room's channel list for a member. The server owns what is new (messages from someone else after the person's read mark); this
 * keeps the last answer, asks again when told the room changed, and moves the person's own mark when a channel is shown. It stops
 * answering when its account scope ends and keeps nothing outside the scope.
 */
export function createRoomChannels(options: RoomChannelsOptions): RoomChannelsController {
  const { scope, roomId, newId } = options;
  const listeners = new Set<() => void>();
  let state = initial;
  // A logical clock for ordering a read against a mark: each read takes a tick when it starts, each kept mark when it lands.
  let clock = 0;
  // Discussions the person has just read: `undefined` while the mark is on its way, else the tick at which the server kept it.
  const clearing = new Map<string, number | undefined>();
  // The furthest place sent for each discussion.
  const sent = new Map<string, number>();

  const publish = (patch: Partial<RoomChannelsState>): void => {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  /** Whether an answer that began at `started` must not bring this discussion's dot back. */
  const heldClear = (discussionId: string, started: number): boolean => {
    if (!clearing.has(discussionId)) return false;
    const kept = clearing.get(discussionId);
    if (kept === undefined || started < kept) return true;
    clearing.delete(discussionId);
    return false;
  };

  const cleared = (row: RoomChannelRow, started: number): RoomChannelRow =>
    row.isNew && heldClear(row.discussionId, started) ? { ...row, isNew: false } : row;

  async function load(): Promise<void> {
    const started = ++clock;
    try {
      const answer = await scope.api.rooms.channels({ version: VERSION, readId: newId(), roomId });
      if (answer.status === 'unavailable') {
        publish({ phase: 'unavailable', view: undefined, offline: false });
        return;
      }
      publish({
        phase: 'ready',
        offline: false,
        view: {
          ...answer,
          channels: answer.channels.map((row) => cleared(row, started)),
          threads: { ...answer.threads, rows: answer.threads.rows.map((row) => cleared(row, started)) },
        },
      });
    } catch (error) {
      const failure = talkFailure(error);
      if (failure === 'ended') return;
      if (failure === 'unavailable') publish({ phase: 'unavailable', view: undefined, offline: false });
      else if (state.phase === 'loading') publish({ phase: 'failed', offline: failure === 'offline' });
      else publish({ offline: true });
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load,
    async markRead(discussionId, throughSequence) {
      const view = state.view;
      const isNew = (row: RoomChannelRow) => row.discussionId === discussionId && row.isNew;
      const showsDot = view !== undefined && [...view.channels, ...view.threads.rows].some(isNew);
      if (view !== undefined && showsDot) {
        const clear = (row: RoomChannelRow): RoomChannelRow => (isNew(row) ? { ...row, isNew: false } : row);
        publish({
          view: {
            ...view,
            channels: view.channels.map(clear),
            threads: { ...view.threads, rows: view.threads.rows.map(clear) },
          },
        });
      }
      // A place already sent is not sent again, unless the dot came back for it (a new reply under the Feed's newest post is
      // reported as the same discussion): then the server still holds something the person has not seen.
      if (!showsDot && throughSequence <= (sent.get(discussionId) ?? 0)) return;
      sent.set(discussionId, Math.max(throughSequence, sent.get(discussionId) ?? 0));
      clearing.set(discussionId, undefined);
      try {
        await scope.api.rooms.markRead({ version: VERSION, roomId, discussionId, throughSequence });
        clearing.set(discussionId, ++clock);
      } catch {
        // The server never got it: forget that it was sent, so the next showing tries again, and let the dot come back.
        clearing.delete(discussionId);
        sent.delete(discussionId);
      }
    },
  };
}
