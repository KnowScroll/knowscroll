import type {
  ConversationContentProjectionSchema,
  SnippetCard,
  ThreadInvite,
  ThreadMessage,
  ThreadParticipant,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { StoredSnippetAnchor } from '../../content/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { contentKey, sequenceEpisodes, type Episodes } from '../../messages/public.js';
import { isParticipant } from '../domain/threads.js';
import type { ContentRef, MessageRow } from './conversation-ports.js';
import { extrasOf, readExtras, type ExtrasContext, type MessageExtras } from './message-extras.js';
import type { SharedLock } from './ports.js';
import type { LoadedThread, ThreadMember, ThreadPorts, ThreadLock } from './thread-ports.js';

type Card = z.infer<typeof ConversationContentProjectionSchema>;

/**
 * A snippet as a card: the stored anchor and the content's current state. A quote, a block's label
 * and its settings description are copied from the exact revision, so they are shown only while the
 * content is not withdrawn: a card inherits its source's availability.
 */
export function snippetCard(anchor: StoredSnippetAnchor, content: Card): SnippetCard {
  const shown = content.status !== 'unavailable';
  switch (anchor.kind) {
    case 'reel_range':
      return { kind: 'reel_range', startMs: anchor.startMs, endMs: anchor.endMs, content };
    case 'scroll_passage':
      return {
        kind: 'scroll_passage',
        blockId: anchor.blockId,
        ...(shown ? { quote: anchor.quote } : {}),
        content,
      };
    case 'scroll_block':
      return {
        kind: 'scroll_block',
        blockId: anchor.blockId,
        blockType: anchor.blockType,
        ...(shown && anchor.label !== '' ? { label: anchor.label } : {}),
        settings:
          anchor.settings === undefined
            ? { included: false }
            : {
                included: true,
                ...(shown && anchor.settings.description !== '' ? { description: anchor.settings.description } : {}),
                personalIncluded: anchor.settings.snapshot.personalIncluded,
              },
        content,
      };
  }
}

/**
 * The wire form of one stored thread message. A row without an author or body is a tombstone: it
 * keeps its place and number and shows nothing else. A content message without its snippet row can
 * only mean a broken invariant and reads as a tombstone, never as a card with an invented anchor.
 */
export function viewThreadMessage(
  row: MessageRow,
  snippets: ReadonlyMap<string, StoredSnippetAnchor>,
  cards: ReadonlyMap<string, Card>,
  extras?: MessageExtras,
): ThreadMessage {
  const identity = { messageId: row.messageId, sequence: row.sequence };
  if (row.author === null || (row.text === null && row.content === null)) return { ...identity, status: 'unavailable' };
  const base = {
    ...identity,
    status: 'available' as const,
    author: row.author,
    recordedAt: row.recordedAt.toISOString(),
    ...extrasOf(row, extras),
  };
  if (row.text !== null) return { ...base, body: { kind: 'text', text: row.text } };
  const anchor = snippets.get(row.messageId);
  if (row.content === null || anchor === undefined) return { ...identity, status: 'unavailable' };
  const content = cards.get(contentKey(row.content)) ?? { status: 'unavailable' as const, target: row.content };
  return {
    ...base,
    body: { kind: 'snippet', snippet: snippetCard(anchor, content), ...(row.note === null ? {} : { note: row.note }) },
  };
}

/**
 * Views a page of thread messages, reading every distinct card and snippet anchor once. With a
 * `context` (the thread, and who reads it) the page also carries reactions and reply quotes; the thread
 * list's last messages are viewed without it.
 */
export async function viewThreadMessages(
  p: ThreadPorts,
  reader: ThreadLock | PersonalScopeTx,
  rows: readonly MessageRow[],
  context?: ExtrasContext,
): Promise<ThreadMessage[]> {
  const withContent = rows.filter((row) => row.content !== null);
  const snippets = await p.threads.snippetsOf(
    reader,
    withContent.map((row) => row.messageId),
  );
  const refs = new Map(withContent.map((row) => [contentKey(row.content!), row.content!]));
  const cards = refs.size === 0 ? [] : await p.conversations.cards(reader, [...refs.values()]);
  const byKey = new Map(cards.map((card) => [contentKey(card.target), card]));
  const extras = context === undefined ? undefined : await readExtras(p.conversations, reader, context, rows);
  return rows.map((row) => viewThreadMessage(row, snippets, byKey, extras));
}

/** Who shows as a participant: members whose place stands, the starter marked, the caller flagged. */
export function participantsOf(loaded: LoadedThread): ThreadParticipant[] {
  return loaded.members.filter(isParticipant).map((member: ThreadMember) => ({
    person: member.person,
    role: member.accountId === loaded.thread.starterAccountId ? 'starter' : 'member',
    joined: !member.pending,
    you: member.accountId === loaded.own.accountId,
  }));
}

/**
 * The lines about friends who were invited after the thread began (D-510), in the order they were. Each is there while the
 * person has a place: it goes when they say no or leave, like their name among the people.
 */
export function invitesOf(loaded: LoadedThread): ThreadInvite[] {
  const there = loaded.members.filter(isParticipant);
  return there
    .flatMap((member) => (member.invitedLater === null ? [] : [{ member, later: member.invitedLater }]))
    .sort(
      (one, two) =>
        one.later.afterSequence - two.later.afterSequence || one.later.at.getTime() - two.later.at.getTime(),
    )
    .map(({ member, later }) => {
      const by = there.find((candidate) => candidate.accountId === member.inviterAccountId)?.person;
      return {
        person: member.person,
        ...(by === undefined ? {} : { by }),
        afterSequence: later.afterSequence,
        invitedAt: later.at.toISOString(),
      };
    });
}

/**
 * The thread's episodes (`sequenceEpisodes`), read on the thread's lock when the caller holds one; `visited` and the
 * series are read on the personal transaction it carries.
 */
export async function threadEpisodes(
  p: ThreadPorts,
  scope: PersonalScopeTx | SharedLock,
  root: ContentRef,
): Promise<Episodes | undefined> {
  const personal = 'shared' in scope ? scope.shared.personal : scope;
  return sequenceEpisodes({
    sequence: () => p.readSequence(personal, root),
    cards: (units) => p.conversations.cards(scope, units),
    visited: (assetIds) => p.readVisited(personal, assetIds),
  });
}

/**
 * For each root that is a part of a declared series, the part it is and how many parts the series has, keyed
 * `<assetId>:<revision>` like the inbox's own roots. A root in no series, in a series of one part, or whose sequence cannot be read, has none.
 * A shared-metadata read of the series only; it says nothing of anyone's progress.
 */
export async function seriesOfRoots(
  p: ThreadPorts,
  scope: PersonalScopeTx,
  roots: readonly ContentRef[],
): Promise<Map<string, { part: number; total: number }>> {
  const found = new Map<string, { part: number; total: number }>();
  const sequences = await p.readSequences(scope, roots);
  for (const [index, root] of roots.entries()) {
    const sequence = sequences[index];
    if (sequence?.kind !== 'series' || sequence.units.length < 2) continue;
    const unit = sequence.units.find((candidate) => candidate.assetId === root.assetId);
    if (unit !== undefined) found.set(contentKey(root), { part: unit.part, total: sequence.units.length });
  }
  return found;
}
