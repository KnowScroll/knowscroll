import type { PublicPersonRef, RoomAuthor } from '@knowscroll/contracts';
import {
  readExtras,
  type ExtrasStore,
  type MessageExtras,
  type QuoteRow,
  type ReactionRow,
} from '../../messages/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { CastMember } from '../domain/residents/cast.js';
import { residentAuthorOf } from './view.js';
import type { AiLevel } from '../domain/membership.js';
import type { MessageRow, RoomLock, RoomPorts } from './ports.js';

/** What a page of a discussion carries beyond its messages: their reactions and the quote of each reply. */
export type RoomExtras = MessageExtras<RoomAuthor>;

/** Who reads and what they may see of a resident: their account, their AI level and the room's cast. */
export interface ExtrasReader {
  readonly accountId: string;
  readonly aiLevel: AiLevel;
  readonly cast: readonly CastMember[];
  /** Whether their page can draw emoji reactions (D-516). */
  readonly emojiReactions: boolean;
}

/** Display name, then person ID, compared by code point: a neutral order that says nothing about who reacted first (D-147). */
const byPerson = (a: PublicPersonRef, b: PublicPersonRef): number => {
  const names = compareCodePoints(a.displayName, b.displayName);
  return names !== 0 ? names : compareCodePoints(a.personId, b.personId);
};
const compareCodePoints = (a: string, b: string): number => {
  const left = [...a];
  const right = [...b];
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const difference = left[index]!.codePointAt(0)! - right[index]!.codePointAt(0)!;
    if (difference !== 0) return difference;
  }
  return left.length - right.length;
};

/**
 * The rooms store as the shared extras rule reads it. The store gives account IDs only; the people behind them, and the reader's
 * blocks, come from Social's public reads, so someone the reader blocked leaves no trace in what the reader sees (D-051).
 */
function extrasStore(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  reader: ExtrasReader,
): ExtrasStore<undefined, RoomAuthor> {
  return {
    async reactionsOf(_unused, discussionId, sequences) {
      const stored = await p.discussions.reactionsOf(lock, discussionId, sequences);
      const accountIds = [...new Set(stored.map((row) => row.accountId))];
      if (accountIds.length === 0) return [];
      const [people, blocked] = await Promise.all([
        p.people.byAccounts(scope, accountIds),
        p.blocked(scope, reader.accountId, accountIds),
      ]);
      return stored
        .flatMap((row): ReactionRow[] => {
          const person = people.get(row.accountId);
          return person === undefined || blocked.has(row.accountId) ? [] : [{ ...row, person }];
        })
        .sort((a, b) => byPerson(a.person, b.person));
    },

    async quotesOf(_unused, discussionId, sequences) {
      const originals = await p.discussions.messagesAt(lock, discussionId, [...new Set(sequences)]);
      const accountIds = [
        ...new Set(originals.flatMap((row) => (row.authorAccountId === null ? [] : [row.authorAccountId]))),
      ];
      const [people, blocked] =
        accountIds.length === 0
          ? [new Map<string, PublicPersonRef>(), new Set<string>()]
          : await Promise.all([p.people.byAccounts(scope, accountIds), p.blocked(scope, reader.accountId, accountIds)]);
      return originals.map((row): QuoteRow<RoomAuthor> => {
        const author = quotedAuthor(row, people, blocked, reader);
        return { sequence: row.sequence, messageId: row.messageId, author, text: row.text, note: row.note };
      });
    },
  };
}

/**
 * Who a reply's original is shown to have been, or none when the reader may not read it: a removed message, a tombstone, a
 * person the reader blocked, an account with no profile, and what a reader whose AI level is Off never receives (a resident
 * speaking on its own). A reply never makes its quote say more than the original's own place on the reader's screen does.
 */
function quotedAuthor(
  row: MessageRow,
  people: ReadonlyMap<string, PublicPersonRef>,
  blocked: ReadonlySet<string>,
  reader: ExtrasReader,
): RoomAuthor | null {
  if (row.hidden) return null;
  if (row.residentId !== null) {
    if (row.trigger !== null && reader.aiLevel === 'off') return null;
    return residentAuthorOf(reader.cast, row.residentId);
  }
  if (row.authorAccountId === null || blocked.has(row.authorAccountId)) return null;
  return people.get(row.authorAccountId) ?? null;
}

/**
 * The reactions on, and the originals quoted by, the messages of one page of one discussion, in two reads however many
 * messages there are (the shared rule, `messages/application/extras.ts`). Pass only messages that are available.
 */
export function readRoomExtras(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  discussionId: string,
  reader: ExtrasReader,
  available: readonly MessageRow[],
): Promise<RoomExtras> {
  return readExtras(
    extrasStore(p, scope, lock, reader),
    undefined,
    { scopeId: discussionId, viewerAccountId: reader.accountId, emojiReactions: reader.emojiReactions },
    available,
  );
}
