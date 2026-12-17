import {
  compareReactionKinds,
  MAX_REACTION_KINDS,
  type MessageReactionKind,
  type PublicPersonRef,
} from '@knowscroll/contracts';
import { quotePreview } from '../domain/quote.js';
import { isOneOfTheFive } from '../domain/reaction-kind.js';
import type { ExtrasStore, QuoteRow } from './ports.js';

export type GroupedReactions = { kind: MessageReactionKind; mine: boolean; people: PublicPersonRef[] }[];

/** The original a reply quotes, as a view shows it: its author and first words, or `unavailable`. */
export interface Quote<Author> {
  readonly messageId: string;
  readonly sequence: number;
  readonly original:
    | { readonly status: 'unavailable' }
    | { readonly status: 'available'; readonly author: Author; readonly preview: string };
}

/** What a page of messages carries beyond the messages themselves: reactions and the quote of each reply. */
export interface MessageExtras<Author> {
  readonly reactions: ReadonlyMap<number, GroupedReactions>;
  readonly quotes: ReadonlyMap<number, QuoteRow<Author>>;
}

/** Whose scope the rows are from and who reads them: reactions are masked for the reader. */
export interface ExtrasContext {
  readonly scopeId: string;
  readonly viewerAccountId: string;
  /** Whether the page that asked can draw emoji reactions. One that was open before D-516 can't, and gets the five only. */
  readonly emojiReactions: boolean;
}

/** The fields of a stored message that extras need. */
export interface ExtrasMessage {
  readonly sequence: number;
  readonly replyToSequence: number | null;
}

/**
 * The reactions on, and the originals quoted by, one page of messages of one scope, in two reads however many
 * messages there are. Pass only the messages that are available (not tombstones or hidden). Reactions of people
 * the reader blocked are left out by the store, so no view can show them; reading changes nothing.
 */
export async function readExtras<R, Author>(
  store: ExtrasStore<R, Author>,
  reader: R,
  context: ExtrasContext,
  available: readonly ExtrasMessage[],
): Promise<MessageExtras<Author>> {
  const [reactionRows, quoteRows] = await Promise.all([
    store.reactionsOf(
      reader,
      context.scopeId,
      available.map((row) => row.sequence),
      context.viewerAccountId,
    ),
    store.quotesOf(
      reader,
      context.scopeId,
      available.flatMap((row) => (row.replyToSequence === null ? [] : [row.replyToSequence])),
    ),
  ]);
  const reactions = new Map<number, GroupedReactions>();
  const kinds = [...new Set(reactionRows.map((row) => row.kind))]
    .filter((kind) => context.emojiReactions || isOneOfTheFive(kind))
    .sort(compareReactionKinds);
  for (const kind of kinds) {
    for (const row of reactionRows.filter((candidate) => candidate.kind === kind)) {
      const forMessage = reactions.get(row.sequence) ?? [];
      const group = forMessage.find((entry) => entry.kind === kind);
      const mine = row.accountId === context.viewerAccountId;
      if (group === undefined) {
        // Two people can add the last ones at the same moment. A page could not read a message with more.
        if (forMessage.length === MAX_REACTION_KINDS) continue;
        forMessage.push({ kind, mine, people: [row.person] });
      } else {
        group.people.push(row.person);
        group.mine ||= mine;
      }
      reactions.set(row.sequence, forMessage);
    }
  }
  return { reactions, quotes: new Map(quoteRows.map((row) => [row.sequence, row])) };
}

const previewOf = (row: QuoteRow<unknown>): string => quotePreview(row.text ?? row.note ?? '');

function quoteOf<Author>(replyToSequence: number, extras: MessageExtras<Author>): Quote<Author> | undefined {
  const row = extras.quotes.get(replyToSequence);
  if (row === undefined) return undefined;
  const original =
    row.author === null
      ? ({ status: 'unavailable' } as const)
      : ({ status: 'available', author: row.author, preview: previewOf(row) } as const);
  return { messageId: row.messageId, sequence: row.sequence, original };
}

/** The `reactions` and `replyTo` fields of one available message; none for a plain message or a page read without extras. */
export function extrasOf<Author>(
  row: ExtrasMessage,
  extras: MessageExtras<Author> | undefined,
): { reactions?: GroupedReactions; replyTo?: Quote<Author> } {
  if (extras === undefined) return {};
  const reactions = extras.reactions.get(row.sequence);
  const replyTo = row.replyToSequence === null ? undefined : quoteOf(row.replyToSequence, extras);
  return { ...(reactions === undefined ? {} : { reactions }), ...(replyTo === undefined ? {} : { replyTo }) };
}
