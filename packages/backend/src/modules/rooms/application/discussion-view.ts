import {
  ROOM_REACTION_PEOPLE_MAX,
  type PublicPersonRef,
  type RoomMention,
  type RoomMessage,
  type RoomReelState,
  type ThreadEpisode,
} from '@knowscroll/contracts';
import type { SequenceUnit, StoredSnippetAnchor } from '../../content/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { snippetCard } from '../../social/public.js';
import type { CastMember } from '../domain/residents/cast.js';
import { residentAuthorOf } from './view.js';
import type { AiLevel } from '../domain/membership.js';
import { extrasOf } from '../../messages/public.js';
import { titlesFor } from './discussion-titles.js';
import { readReelStates } from './reel-view.js';
import { readRoomExtras, type RoomExtras } from './room-extras.js';
import type {
  AskedFor,
  ContentCard,
  ContentRef,
  DiscussionRow,
  MessageRow,
  RoomLock,
  RoomPorts,
  StoredMention,
  TopicTag,
} from './ports.js';

const keyOf = (ref: ContentRef) => `${ref.assetId}:${String(ref.assetRevision)}`;

/** A message nobody can read any more: a deleted account's, kept so the numbering stays whole. */
const isTombstone = (row: MessageRow): boolean =>
  row.authorAccountId === null &&
  row.residentId === null &&
  row.text === null &&
  row.content === null &&
  row.topicDiscussionId === null;

/** Who is reading, as far as the shape of a message depends on it. */
export interface Reader {
  /** Their account: a message that mentions it is tinted for them. */
  readonly accountId: string;
  /** A moderator can still review a blocked author's words. */
  readonly moderator: boolean;
  /** Their AI level: Off receives no words of a resident that spoke on its own. */
  readonly aiLevel: AiLevel;
  /** The room's cast, for the names residents go by. */
  readonly cast: readonly CastMember[];
}

/** What a page of messages needs besides the rows, read once for the whole page. */
export interface ViewLookups {
  readonly authors: ReadonlyMap<string, PublicPersonRef>;
  readonly snippets: ReadonlyMap<string, StoredSnippetAnchor>;
  readonly cards: ReadonlyMap<string, ContentCard>;
  /** Accounts the reader blocked. */
  readonly blocked: ReadonlySet<string>;
  /** For a resident's message that answered an ask: what was asked. */
  readonly asks: ReadonlyMap<string, AskedFor>;
  /** The topics that cards of the page name. */
  readonly topics: ReadonlyMap<string, { readonly title: string; readonly tag: TopicTag | null }>;
  /** The messages of the page the reader marked Useful. */
  readonly useful: ReadonlySet<string>;
  /** Where the answers of the page that earned the room a star stand among their constellation's seven (D-346). */
  readonly starPlaces: ReadonlyMap<string, number>;
  /** The reactions on the page's messages and the quote of each reply, as this reader may see them. */
  readonly extras: RoomExtras;
  /** The mentions stored on the page's messages, by sequence, in text order. */
  readonly mentions: ReadonlyMap<number, readonly StoredMention[]>;
  /** What each Scroll card of the page says about making a Reel of it, by message ID (v6 5.7). */
  readonly reels: ReadonlyMap<string, RoomReelState>;
  /** Of the accounts that asked for the Reels the page's cards hold, those still in the room: the others are not named. */
  readonly reelAskersHere: ReadonlySet<string>;
}

/**
 * The chips of a message: each stored mention that names a person with a profile (a deleted account's mentions are gone, and an account with no
 * profile reads as plain words) or a resident, in text order. A person who left the room is still a chip: it is part of what the author wrote.
 */
function mentionsOf(row: MessageRow, lookups: ViewLookups, reader: Reader): RoomMention[] {
  return (lookups.mentions.get(row.sequence) ?? []).flatMap((mention): RoomMention[] => {
    const place = { start: mention.start, length: mention.length };
    if (mention.kind === 'resident')
      return [
        {
          kind: 'resident',
          resident: residentAuthorOf(reader.cast, mention.residentId),
          ...place,
        },
      ];
    const person = lookups.authors.get(mention.accountId);
    return person === undefined ? [] : [{ kind: 'person', person, ...place }];
  });
}

/**
 * The wire form of one stored message. A hidden message is a marker with its place and number; a
 * tombstone is a different marker; an AI contribution carries its fixed label and kind and never
 * a person's identity. A person's message whose author cannot be named (no profile) reads as a
 * tombstone, never as an invented author. A card message without its anchor row reads as a plain card.
 * A message by someone the reader has blocked is a marker for the reader: D-051 keeps a room open to the
 * blocked person, but the blocker never has to read them. A moderator who blocked the author still gets the
 * words, flagged `blockedByYou`, because moderating needs them: the client keeps them collapsed until asked.
 * A resident's message carries its name and, when it spoke on its own, why; for a reader whose AI level is Off
 * it is a `muted` marker with no words, and for Quieter it is `folded` (an asked contribution always shows in full).
 */
export function viewRoomMessage(row: MessageRow, lookups: ViewLookups, reader: Reader): RoomMessage {
  const { authors, snippets, cards, blocked } = lookups;
  const identity = { messageId: row.messageId, sequence: row.sequence };
  if (row.hidden) return { ...identity, status: 'removed' };
  if (isTombstone(row)) return { ...identity, status: 'unavailable' };
  if (row.reelCard !== null && row.content !== null) {
    // A card the Reel queue posted: no author and no words. Who asked is named only while that person has a profile, is still in the room
    // and is not blocked by the reader.
    const content = cards.get(keyOf(row.content)) ?? { status: 'unavailable' as const, target: row.content };
    const askerId = row.reelAskedBy;
    const asker =
      askerId === null || !lookups.reelAskersHere.has(askerId) || blocked.has(askerId)
        ? undefined
        : authors.get(askerId);
    return {
      ...identity,
      status: 'reel_card',
      recordedAt: row.recordedAt.toISOString(),
      card:
        row.reelCard === 'ready'
          ? { state: 'ready', reel: content }
          : { state: 'failed', scroll: content, engineRan: row.reelCard === 'failed_after_run' },
      ...(asker === undefined ? {} : { askedBy: asker }),
    };
  }
  // A person the reader has blocked: their words are collapsed for this reader and for no one else. A
  // moderator still has to be able to moderate them, so they get the words, flagged for the client to keep collapsed.
  const signer = row.authorAccountId;
  const blockedAuthor = signer !== null && blocked.has(signer);
  if (blockedAuthor && !reader.moderator) return { ...identity, status: 'blocked' };
  // Only a person's own account earns a star: a resident has none to look up.
  const place = row.authorAccountId === null ? undefined : lookups.starPlaces.get(row.messageId);
  const { reactions, replyTo } = extrasOf(row, lookups.extras);
  const mentions = mentionsOf(row, lookups, reader);
  // A reader who blocked the author reads the message collapsed, so it is never tinted for them. Your own words name you without a tint.
  const mentionsYou =
    !blockedAuthor &&
    signer !== reader.accountId &&
    (lookups.mentions.get(row.sequence) ?? []).some(
      (mention) => mention.kind === 'person' && mention.accountId === reader.accountId,
    );
  const base = {
    ...identity,
    status: 'available' as const,
    recordedAt: row.recordedAt.toISOString(),
    ...(blockedAuthor ? { blockedByYou: true as const } : {}),
    ...(lookups.useful.has(row.messageId) ? { usefulByYou: true as const } : {}),
    ...(place === undefined ? {} : { star: { place } }),
    ...(reactions === undefined
      ? {}
      : {
          reactions: reactions.map((group) => ({ ...group, people: group.people.slice(0, ROOM_REACTION_PEOPLE_MAX) })),
        }),
    ...(replyTo === undefined ? {} : { replyTo }),
    ...(mentions.length === 0 ? {} : { mentions }),
    ...(mentionsYou ? { mentionsYou: true as const } : {}),
    ...(lookups.reels.has(row.messageId) ? { reel: lookups.reels.get(row.messageId)! } : {}),
  };
  if (row.residentId !== null && row.aiKind !== null && row.text !== null) {
    if (row.trigger !== null && reader.aiLevel === 'off') return { ...identity, status: 'muted' };
    const asked = lookups.asks.get(row.messageId);
    const askerId = asked?.byAccountId ?? undefined;
    // A person the reader blocked is left out of "asked by", as everywhere in a room (D-051).
    const asker = askerId === undefined || blocked.has(askerId) ? undefined : authors.get(askerId);
    return {
      ...base,
      author: residentAuthorOf(reader.cast, row.residentId),
      body: { kind: 'text', text: row.text },
      suggestion: row.aiKind,
      ...(row.trigger === null ? {} : { trigger: row.trigger }),
      ...(asked === undefined
        ? {}
        : {
            ask: {
              kind: asked.kind,
              ...(asker === undefined ? {} : { by: asker }),
              ...(asked.aboutMessageId === null ? {} : { about: asked.aboutMessageId }),
            },
          }),
      ...(row.trigger !== null && reader.aiLevel === 'quieter' ? { folded: true as const } : {}),
    };
  }
  const author = row.authorAccountId === null ? undefined : authors.get(row.authorAccountId);
  if (author === undefined) return { ...identity, status: 'unavailable' };
  if (row.text !== null) return { ...base, author, body: { kind: 'text', text: row.text } };
  if (row.topicDiscussionId !== null) {
    const topic = lookups.topics.get(row.topicDiscussionId);
    return topic === undefined
      ? { ...identity, status: 'unavailable' }
      : {
          ...base,
          author,
          body: {
            kind: 'topic',
            topic: {
              discussionId: row.topicDiscussionId,
              title: topic.title,
              ...(topic.tag === null ? {} : { tag: topic.tag }),
            },
          },
        };
  }
  if (row.content === null) return { ...identity, status: 'unavailable' };
  const content = cards.get(keyOf(row.content)) ?? { status: 'unavailable' as const, target: row.content };
  const note = row.note === null ? {} : { note: row.note };
  const anchor = snippets.get(row.messageId);
  return anchor === undefined
    ? { ...base, author, body: { kind: 'content', content, ...note } }
    : { ...base, author, body: { kind: 'snippet', snippet: snippetCard(anchor, content), ...note } };
}

/** Views a page of messages, reading every distinct author, card, snippet anchor, ask and topic once. */
export async function viewRoomMessages(
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  rows: readonly MessageRow[],
  viewer: Reader,
  discussionId: string,
): Promise<RoomMessage[]> {
  const shown = rows.filter((row) => !row.hidden);
  const sequences = shown.map((row) => row.sequence);
  const mentionRows = await p.discussions.mentionsOf(lock, discussionId, sequences);
  const withContent = shown.filter((row) => row.content !== null);
  const snippets = await p.discussions.snippetsOf(
    lock,
    withContent.map((row) => row.messageId),
  );
  const refs = new Map(withContent.map((row) => [keyOf(row.content!), row.content!]));
  const cards = refs.size === 0 ? [] : await p.readContent(scope, [...refs.values()]);
  const asks = await p.ai.askedFor(
    lock,
    shown.filter((row) => row.residentId !== null && row.trigger === null).map((row) => row.messageId),
  );
  // The people who asked for a Reel are named on its card only while they are in the room (`membersAmong`).
  const askerIds = [...new Set(shown.flatMap((row) => (row.reelAskedBy === null ? [] : [row.reelAskedBy])))];
  const reelAskersHere = askerIds.length === 0 ? new Set<string>() : await p.rooms.membersAmong(lock, askerIds);
  const authorIds = [
    ...new Set([
      ...shown.flatMap((row) => {
        const signer = row.authorAccountId;
        return signer === null ? [] : [signer];
      }),
      ...askerIds.filter((accountId) => reelAskersHere.has(accountId)),
      ...[...asks.values()].flatMap((asked) => (asked.byAccountId === null ? [] : [asked.byAccountId])),
      ...mentionRows.flatMap((mention) => (mention.kind === 'person' ? [mention.accountId] : [])),
    ]),
  ];
  const authors =
    authorIds.length === 0 ? new Map<string, PublicPersonRef>() : await p.people.byAccounts(scope, authorIds);
  const blocked = authorIds.length === 0 ? new Set<string>() : await p.blocked(scope, viewer.accountId, authorIds);
  const topicRows: DiscussionRow[] = [];
  for (const id of new Set(shown.flatMap((row) => (row.topicDiscussionId === null ? [] : [row.topicDiscussionId])))) {
    const discussion = await p.discussions.load(lock, id);
    if (discussion !== undefined) topicRows.push(discussion);
  }
  const topicTitles = await titlesFor(p, scope, lock, viewer.accountId, topicRows);
  const topics = new Map(
    topicRows.map((row) => [row.discussionId, { title: topicTitles.get(row.discussionId)!, tag: row.tag }]),
  );
  const useful = await p.discussions.usefulAmong(
    lock,
    viewer.accountId,
    shown.map((row) => row.messageId),
  );
  const starPlaces = await p.sky.placesOf(
    lock,
    shown.filter((row) => row.authorAccountId !== null && row.text !== null).map((row) => row.messageId),
  );
  const extras = await readRoomExtras(
    p,
    scope,
    lock,
    discussionId,
    viewer,
    shown.filter((row) => !isTombstone(row)),
  );
  const mentions = new Map<number, StoredMention[]>();
  for (const mention of mentionRows)
    mentions.set(mention.sequence, [...(mentions.get(mention.sequence) ?? []), mention]);
  const cardsByKey = new Map(cards.map((card) => [keyOf(card.target), card]));
  const reels = await readReelStates(p, scope, lock, shown, cardsByKey);
  const lookups: ViewLookups = {
    authors,
    snippets,
    cards: cardsByKey,
    blocked,
    asks,
    topics,
    useful,
    starPlaces,
    extras,
    mentions,
    reels,
    reelAskersHere,
  };
  return rows.map((row) => viewRoomMessage(row, lookups, viewer));
}

function episodeOf(
  unit: SequenceUnit,
  card: ContentCard | undefined,
  visited: ReadonlySet<string>,
  inSeries: boolean,
): ThreadEpisode {
  const metadata =
    card?.status === 'available' ? card.metadata : card?.status === 'corrected' ? card.current.metadata : undefined;
  return {
    assetId: unit.assetId,
    assetRevision: unit.assetRevision,
    kind: unit.kind,
    ...(inSeries && unit.part !== undefined ? { part: unit.part } : {}),
    title: metadata?.title ?? 'No longer available',
    state: card?.status === 'available' ? 'ready' : card?.status === 'corrected' ? 'corrected' : 'unavailable',
    visited: visited.has(unit.assetId),
  };
}

/**
 * The discussion's episodes: the declared series its root belongs to, by part, or the root alone.
 * `visited` is the caller's own history only (they activated that content); it says nothing of what
 * another member has seen and is never a grade. A unit that is corrected or withdrawn says so;
 * nothing is substituted for it.
 */
export async function discussionEpisodes(
  p: RoomPorts,
  scope: PersonalScopeTx,
  root: ContentRef,
): Promise<
  { sequence: { kind: 'single' } | { kind: 'series'; total: number }; episodes: ThreadEpisode[] } | undefined
> {
  const sequence = await p.readSequence(scope, root);
  if (sequence === undefined) return undefined;
  const units = sequence.kind === 'single' ? [sequence.unit] : sequence.units;
  const cards = await p.readContent(scope, units);
  const byKey = new Map(cards.map((card) => [keyOf(card.target), card]));
  const visited = await p.readVisited(scope, [...new Set(units.map((unit) => unit.assetId))]);
  const inSeries = sequence.kind === 'series';
  return {
    sequence: inSeries ? { kind: 'series', total: units.length } : { kind: 'single' },
    episodes: units.map((unit) => episodeOf(unit, byKey.get(keyOf(unit)), visited, inSeries)),
  };
}
