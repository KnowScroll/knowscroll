import {
  SearchTalkSchema,
  TalkSearchPageSchema,
  type TalkSearchPage,
  type TalkSearchPlace,
} from '@knowscroll/contracts';
import type { ReadOwnStanding } from '../../access/public.js';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { contentKey } from '../../messages/public.js';
import { historyCursor } from '../domain/cursors.js';
import {
  excerptOf,
  likePattern,
  searchWords,
  talkSearchCursor,
  type TalkSearchPosition,
} from '../domain/talk-search.js';
import type { ContentRef, ConversationPorts } from './conversation-ports.js';
import { refuse, searchEnvelope, type Result, type SocialPorts } from './ports.js';

/** The longest the database may look for the words, in milliseconds. The caller's own scope is held meanwhile. */
export const TALK_SEARCH_LIMIT_MS = 1_000;

/** How many messages after the one found the page that is read from `around` may have. */
const MESSAGES_AFTER = 15;

/** One message that has every word, with the chat it is in as the caller's own lists would show it. */
export interface TalkSearchRow {
  readonly conversationId: string;
  readonly membershipId: string;
  readonly membershipRevision: number;
  /** The other person of a direct chat, or the name and the root of a thread. */
  readonly place:
    | { readonly kind: 'direct'; readonly peer: TalkPerson }
    | { readonly kind: 'thread'; readonly name: string | null; readonly root: ContentRef };
  readonly messageId: string;
  readonly sequence: number;
  readonly author: TalkPerson;
  /** The caller wrote it. */
  readonly mine: boolean;
  readonly recordedAt: Date;
  /** The text of the message, or the note on what was shared. */
  readonly words: string;
}
type TalkPerson = Extract<TalkSearchPlace, { kind: 'direct' }>['peer'];

export interface TalkSearchStore {
  /**
   * The newest messages that match every pattern, in the direct chats and, `inThreads`, the joined threads `accountId` can open now. A removed
   * message has no words, so it is never among them. `too_slow` when the database was stopped after `limitMs`.
   */
  find(
    scope: PersonalScopeTx,
    query: {
      readonly accountId: string;
      readonly patterns: readonly string[];
      readonly inThreads: boolean;
      readonly within?: string;
      readonly after?: TalkSearchPosition;
      readonly limit: number;
      readonly limitMs: number;
    },
  ): Promise<{ readonly kind: 'done'; readonly value: readonly TalkSearchRow[] } | { readonly kind: 'too_slow' }>;
}

export interface TalkSearchPorts extends Pick<SocialPorts, 'withScope' | 'fenceOwn'> {
  readonly search: TalkSearchStore;
  readonly readOwnStanding: ReadOwnStanding;
  cards(scope: PersonalScopeTx, refs: readonly ContentRef[]): ReturnType<ConversationPorts['conversations']['cards']>;
  readonly limitMs: number;
}

const ok = <T>(value: T): Result<T> => ({ kind: 'ok', value });
/**
 * Finds the caller's messages by their words (D-511).
 *
 * Authority: the caller's own scope and active account. The search looks only where the two inboxes of Talk would let the
 * caller in at this moment, so a message of a thread they haven't joined, of a friendship that ended, or that was removed can't
 * be found, and nothing says that it is there. `within` narrows the search to one chat; one the caller can't open has nothing.
 * Effects: none. Nothing is written, and the words are in no log line, no receipt and no evidence.
 * Failure: a search the database can't finish in time answers `too_slow`; the caller can try more letters.
 */
export function makeSearchTalk(p: TalkSearchPorts) {
  return async (authority: PersonalAuthority, input: unknown): Promise<Result<TalkSearchPage>> => {
    const parsed = SearchTalkSchema.safeParse(input);
    if (!parsed.success) return refuse('invalid_input');
    const query = parsed.data;
    const result = await p.withScope(authority, async (scope) => {
      const gate = await p.fenceOwn(scope);
      if (gate.kind !== 'active') return refuse('unavailable');
      const envelope = { ...searchEnvelope(scope), readId: query.readId };
      const after = query.cursor === undefined ? undefined : talkSearchCursor.decode(query.cursor);
      if (query.cursor !== undefined && after === undefined)
        return ok(TalkSearchPageSchema.parse({ ...envelope, status: 'refresh_required' }));
      const words = searchWords(query.words);
      const found = await p.search.find(scope, {
        accountId: gate.owner.accountId,
        patterns: words.map(likePattern),
        inThreads: (await p.readOwnStanding(scope)).features.threads === 'on',
        ...(query.within === undefined ? {} : { within: query.within }),
        ...(after === undefined ? {} : { after }),
        limit: query.limit + 1,
        limitMs: p.limitMs,
      });
      if (found.kind === 'too_slow') return ok(TalkSearchPageSchema.parse({ ...envelope, status: 'too_slow' }));
      const rows = found.value.slice(0, query.limit);
      const placeOf = await placesOf(p, scope, rows);
      const last = rows.at(-1);
      return ok(
        TalkSearchPageSchema.parse({
          ...envelope,
          status: 'ready',
          limit: query.limit,
          items: rows.map((row) => ({
            place: placeOf(row),
            messageId: row.messageId,
            sequence: row.sequence,
            author: row.author,
            mine: row.mine,
            recordedAt: row.recordedAt.toISOString(),
            excerpt: excerptOf(row.words, words),
            around: historyCursor.encode({
              conversationId: row.conversationId,
              beforeSequence: row.sequence + MESSAGES_AFTER + 1,
            }),
          })),
          continuation:
            found.value.length > query.limit && last !== undefined
              ? {
                  kind: 'more',
                  cursor: talkSearchCursor.encode({ recordedMs: last.recordedAt.getTime(), messageId: last.messageId }),
                }
              : { kind: 'end' },
        }),
      );
    });
    return result.kind === 'entered' ? result.value : refuse('unavailable');
  };
}

/** How each row's chat is named: a thread without a name of its own is known by what it was started on, as it is now. */
async function placesOf(
  p: TalkSearchPorts,
  scope: PersonalScopeTx,
  rows: readonly TalkSearchRow[],
): Promise<(row: TalkSearchRow) => TalkSearchPlace> {
  const roots = new Map(
    rows.flatMap(({ place }) => (place.kind === 'thread' ? [[contentKey(place.root), place.root] as const] : [])),
  );
  const cards = roots.size === 0 ? [] : await p.cards(scope, [...roots.values()]);
  const cardOf = new Map(cards.map((card) => [contentKey(card.target), card]));
  return ({ place, conversationId, membershipId, membershipRevision }) =>
    place.kind === 'direct'
      ? { kind: 'direct', conversation: { conversationId, membershipId, membershipRevision }, peer: place.peer }
      : {
          kind: 'thread',
          thread: { threadId: conversationId, membershipId, membershipRevision },
          ...(place.name === null ? {} : { name: place.name }),
          root: cardOf.get(contentKey(place.root)) ?? { status: 'unavailable', target: place.root },
        };
}
