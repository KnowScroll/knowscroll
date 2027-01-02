import type { Locator, Page } from '@playwright/test';
import { compareReactionKinds, MESSAGE_REACTION_KINDS } from '@knowscroll/contracts';
import { answerAccess } from './access-answer';
import { fadesDone } from './axe';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { id } from './encounter-fixture';

/**
 * One direct conversation between two labelled people, served over HTTP fixtures to two browser pages at
 * once (no backend). What one page sends the other reads, so replies, reactions and the changes feed can be
 * exercised from both sides. It keeps the real server's rules that the client depends on: gapless sequences,
 * a fresh change number for a changed reaction, one reaction per person and kind, a reply only to a
 * message of this conversation, per-reader `mine`, and SEEN (D-066, D-150): each person's read position moves only by
 * their own mark-read, a second "shared" position moves with it only while their own switch is on, and the other
 * person is told the shared position only while both people's switches are on.
 * Authored names, never product data.
 */
export type Who = 'asha' | 'ravi';

const person = (n: number, name: string) => ({
  kind: 'person' as const,
  personId: id(10 + n),
  handle: `ci.${name.toLowerCase()}`,
  displayName: `${name} fixture`,
});
const people = { asha: person(0, 'Asha'), ravi: person(1, 'Ravi') };
const accounts = {
  asha: { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'asha@fixture.test' },
  ravi: { accountId: id(3), universeId: id(4), privacyEpoch: 1, email: 'ravi@fixture.test' },
};
const other = (who: Who): Who => (who === 'asha' ? 'ravi' : 'asha');
export const pairConversation = (who: Who) => ({
  conversationId: id(20),
  membershipId: id(who === 'asha' ? 21 : 22),
  membershipRevision: 1,
});
export const pairAddress = (who: Who) => {
  const reference = pairConversation(who);
  return `/conversations/${reference.conversationId}?m=${reference.membershipId}&r=1`;
};

interface Stored {
  sequence: number;
  changeSequence: number;
  messageId: string;
  author: Who;
  recordedAt: string;
  text: string;
  /** A shared Reel or Scroll; its words are then the note. */
  shared?: SharedWork;
  replyTo: number | null;
  reactions: { kind: string; by: Who }[];
}

export interface SharedWork {
  readonly kind: 'reel' | 'scroll';
  readonly title: string;
  readonly assetId: string;
}

const isOneOfTheFive = (kind: string) => (MESSAGE_REACTION_KINDS as readonly string[]).includes(kind);
const cursor = (n: number) => `kcc1_${'A'.repeat(25)}${String(n)}`;
const historyCursor = (before: number) => `kch1_${'A'.repeat(25)}${String(before)}`;
const cursorValue = (token: string) => Number(token.replace(/^kcc1_A*/, ''));

export function pairWorld() {
  const messages: Stored[] = [];
  let changes = 0;
  /** How far each person has read: moved by their own mark-read only, whether or not they share it. */
  const readThrough: Record<Who, number> = { asha: 0, ravi: 0 };
  /** How far each person has read while their own switch was on: the only position the other can be told. */
  const sharedThrough: Record<Who, number> = { asha: 0, ravi: 0 };
  /** Each person's SEEN switch (on by default) and its revision. */
  const sharing: Record<Who, { shared: boolean; revision: number }> = {
    asha: { shared: true, revision: 1 },
    ravi: { shared: true, revision: 1 },
  };
  /** What the server may tell `who` about the other person's reading: only while both share. */
  const peerReadFor = (who: Who) =>
    sharing.asha.shared && sharing.ravi.shared ? { peerRead: { throughSequence: sharedThrough[other(who)] } } : {};
  const find = (sequence: number) => messages.find((message) => message.sequence === sequence)!;

  /** Threads both are in, for Talk's list and "Shared here". */
  const threads: { name: string; root: SharedWork; unread: number }[] = [];
  let universeShared = false;
  /** What each person kept, the newest first. */
  const kept: Record<Who, readonly SharedWork[]> = { asha: [], ravi: [] };
  /** What was asked to be made, the chat and threads, and what was searched for. */
  const asked = { chats: 0, threads: [] as Record<string, unknown>[], searches: [] as Record<string, unknown>[] };

  const contentOf = ({ kind, title, assetId }: SharedWork) => ({
    status: 'available',
    target: { assetId, assetRevision: 1 },
    metadata: { kind, title, summary: 'An authored summary.', language: 'en' },
  });
  const quoteOf = (sequence: number) => {
    const original = find(sequence);
    return {
      messageId: original.messageId,
      sequence,
      original: { status: 'available', author: people[original.author], preview: original.text },
    };
  };
  /** Like the server: emoji reactions only for a page that says it can draw them (D-516). */
  const reactionsFor = (message: Stored, viewer: Who, emoji: boolean) => {
    const reactions = [...new Set(message.reactions.map(({ kind }) => kind))]
      .filter((kind) => emoji || isOneOfTheFive(kind))
      .sort(compareReactionKinds)
      .map((kind) => {
        const by = message.reactions.filter((reaction) => reaction.kind === kind);
        return {
          kind,
          mine: by.some((reaction) => reaction.by === viewer),
          people: by.map((reaction) => people[reaction.by]),
        };
      });
    return reactions.length === 0 ? {} : { reactions };
  };
  const view = (message: Stored, viewer: Who, read: Record<string, unknown>) => ({
    messageId: message.messageId,
    sequence: message.sequence,
    status: 'available',
    author: people[message.author],
    recordedAt: message.recordedAt,
    ...(message.replyTo === null ? {} : { replyTo: quoteOf(message.replyTo) }),
    ...reactionsFor(message, viewer, read['emojiReactions'] === true),
    body:
      message.shared === undefined
        ? { kind: 'text', text: message.text }
        : {
            kind: 'content',
            content: contentOf(message.shared),
            ...(message.text === '' ? {} : { note: message.text }),
          },
  });

  const world = {
    messages,
    asked,
    /** A message by `who`, `minutesAgo` minutes ago, optionally answering the one with this sequence. */
    say(who: Who, text: string, options: { replyTo?: number; minutesAgo?: number; shared?: SharedWork } = {}) {
      const sequence = messages.length + 1;
      messages.push({
        sequence,
        changeSequence: ++changes,
        messageId: id(1000 + sequence),
        author: who,
        recordedAt: new Date(Date.now() - (options.minutesAgo ?? 0) * 60_000).toISOString(),
        text,
        ...(options.shared === undefined ? {} : { shared: options.shared }),
        replyTo: options.replyTo ?? null,
        reactions: [],
      });
      return sequence;
    },
    react(who: Who, sequence: number, kind: string, present: boolean) {
      const message = find(sequence);
      const held = message.reactions.some((reaction) => reaction.kind === kind && reaction.by === who);
      if (held === present) return false;
      message.reactions = present
        ? [...message.reactions, { kind, by: who }]
        : message.reactions.filter((reaction) => !(reaction.kind === kind && reaction.by === who));
      message.changeSequence = ++changes;
      return true;
    },
    /** Both are in this thread, about this work. */
    inThread(name: string, root: SharedWork, unread = 0) {
      threads.push({ name, root, unread });
    },
    /** What this person has in Keep, the newest first: what they can share into the chat. */
    keeps(who: Who, works: readonly SharedWork[]) {
      kept[who] = works;
    },
    /** Each lets the other visit their universe; without it a visit is refused. */
    shareUniverses() {
      universeShared = true;
    },
    /** Turns a person's own SEEN switch on or off, as their Account page would. */
    setSeen(who: Who, shared: boolean) {
      if (sharing[who].shared !== shared) sharing[who].revision += 1;
      sharing[who].shared = shared;
    },
    /** How far this person has read, and how far while sharing. */
    readThrough: (who: Who) => readThrough[who],
    sharedThrough: (who: Who) => sharedThrough[who],
    /** What the reactions on a message are now, as "who:kind". */
    reactionsOn: (sequence: number) => find(sequence).reactions.map((reaction) => `${reaction.by}:${reaction.kind}`),
    replyOf: (sequence: number) => find(sequence).replyTo,
    /** The answers for the page of `who`: a path and a body in, a response out. */
    handler(who: Who) {
      const scope = { accountId: accounts[who].accountId, privacyEpoch: 1 };
      const direct = { version: 'direct-conversation.v1', scope };
      const receipt = (body: Record<string, unknown>) => ({
        ...direct,
        commandId: body['commandId'],
        recordedAt: new Date().toISOString(),
        replayed: false,
        outcome: 'accepted',
        conversation: pairConversation(who),
      });
      const problem = {
        status: 404,
        json: {
          type: 'https://knowscroll.space/problems/SHARING_UNAVAILABLE',
          title: 'SHARING_UNAVAILABLE',
          status: 404,
          code: 'SHARING_UNAVAILABLE',
        },
      };
      return (path: string, body: Record<string, unknown>): { json: unknown } | { status: number; json: unknown } => {
        const newest = messages.at(-1);
        switch (path) {
          case '/v1/social/conversations/inbox':
            return {
              json: {
                ...direct,
                readId: body['readId'],
                status: 'ready',
                limit: body['limit'],
                viewRevision: 1,
                items:
                  newest === undefined
                    ? []
                    : [
                        {
                          conversation: pairConversation(who),
                          peer: people[other(who)],
                          latestMessageSequence: newest.sequence,
                          own: { readThroughSequence: newest.sequence, muted: false },
                          lastMessage: view({ ...newest, reactions: [], replyTo: null }, who, body),
                        },
                      ],
                continuation: { kind: 'end' },
              },
            };
          case '/v1/social/conversations/read': {
            const limit = Number(body['limit']);
            const page = messages.slice(-limit);
            return {
              json: {
                ...direct,
                readId: body['readId'],
                status: 'ready',
                conversation: pairConversation(who),
                peer: people[other(who)],
                own: { readThroughSequence: readThrough[who], muted: false },
                ...peerReadFor(who),
                latestMessageSequence: messages.length,
                messages: page.map((message) => view(message, who, body)),
                limit,
                history:
                  messages.length > limit
                    ? { kind: 'more', cursor: historyCursor(messages.length - limit + 1) }
                    : { kind: 'end' },
                catchUpCursor: cursor(changes),
              },
            };
          }
          case '/v1/social/conversations/history': {
            const before = Number(String(body['cursor']).replace(/^kch1_A*/, ''));
            const limit = Number(body['limit']);
            const page = messages.filter((message) => message.sequence < before).slice(-limit);
            const first = page[0];
            return {
              json: {
                ...direct,
                readId: body['readId'],
                status: 'ready',
                conversation: pairConversation(who),
                limit,
                requestCursor: body['cursor'],
                messages: page.map((message) => view(message, who, body)),
                continuation:
                  first !== undefined && first.sequence > 1
                    ? { kind: 'more', cursor: historyCursor(first.sequence) }
                    : { kind: 'end' },
                ...(before > messages.length ? {} : { newer: historyCursor(before + limit) }),
              },
            };
          }
          // Newest first, like the server; the words are plain ones, in any case.
          case '/v1/social/search': {
            asked.searches.push(body);
            const words = String(body['words']).toLowerCase();
            const { conversationId } = pairConversation(who);
            const here = body['within'] === undefined || body['within'] === conversationId;
            const hits = messages.filter(({ text }) => here && text.toLowerCase().includes(words)).toReversed();
            return {
              json: {
                version: 'talk-search.v1',
                readId: body['readId'],
                scope,
                status: 'ready',
                limit: body['limit'],
                items: hits.slice(0, Number(body['limit'])).map((message) => ({
                  place: { kind: 'direct', conversation: pairConversation(who), peer: people[other(who)] },
                  messageId: message.messageId,
                  sequence: message.sequence,
                  author: people[message.author],
                  mine: message.author === who,
                  recordedAt: message.recordedAt,
                  excerpt: message.text,
                  around: historyCursor(message.sequence + 25),
                })),
                continuation: { kind: 'end' },
              },
            };
          }
          case '/v1/social/conversations/changes': {
            const after = cursorValue(String(body['cursor']));
            const page = messages
              .filter((message) => message.changeSequence > after)
              .sort((a, b) => a.changeSequence - b.changeSequence);
            return {
              json: {
                ...direct,
                readId: body['readId'],
                status: 'ready',
                conversation: pairConversation(who),
                limit: body['limit'],
                requestCursor: body['cursor'],
                ...peerReadFor(who),
                fromChangeSequence: after,
                throughChangeSequence: changes,
                changes: page.map((message) => ({
                  changeSequence: message.changeSequence,
                  message: view(message, who, body),
                })),
                continuation: { kind: 'caught_up', cursor: cursor(changes) },
              },
            };
          }
          case '/v1/social/friends/page':
            return {
              json: {
                version: 'friend-pages.v2',
                requestId: body['requestId'],
                scope,
                filter: body['filter'],
                snapshotRevision: 1,
                items: [
                  {
                    state: 'friends',
                    peer: people[other(who)],
                    pairRevision: 1,
                    availability: { state: 'unknown' },
                  },
                ],
              },
            };
          case '/v1/social/conversations/start':
            asked.chats += 1;
            return {
              json: { ...receipt(body), operation: 'conversation.start', peerPersonId: people[other(who)].personId },
            };
          case '/v1/social/threads/create':
            asked.threads.push(body);
            return {
              json: {
                version: 'content-thread.v1',
                scope,
                commandId: body['commandId'],
                recordedAt: new Date().toISOString(),
                replayed: false,
                outcome: 'accepted',
                operation: 'thread.create',
                thread: { threadId: id(440), membershipId: id(441), membershipRevision: 1 },
              },
            };
          case '/v1/social/conversations/send': {
            const sent = body['body'] as
              | { kind: 'text'; text: string }
              | { kind: 'content'; target: { assetId: string; assetRevision: number }; note?: string };
            if (sent.kind === 'content') {
              const shared = kept[who].find(({ assetId }) => assetId === sent.target.assetId);
              if (shared === undefined) return problem;
              const sequence = world.say(who, sent.note ?? '', { shared });
              return {
                json: {
                  ...receipt(body),
                  operation: 'message.send',
                  messageId: id(1000 + sequence),
                  messageSequence: sequence,
                  sent: { kind: 'content', target: sent.target },
                },
              };
            }
            const answered = body['replyTo'];
            const original = answered === undefined ? undefined : messages.find((m) => m.messageId === answered);
            if (answered !== undefined && original === undefined) return problem;
            const sequence = world.say(who, sent.text, original === undefined ? {} : { replyTo: original.sequence });
            return {
              json: {
                ...receipt(body),
                operation: 'message.send',
                messageId: id(1000 + sequence),
                messageSequence: sequence,
                sent: { kind: 'text' },
              },
            };
          }
          case '/v1/saved':
            return {
              json: {
                pagination: 'saved-page.v1',
                consistency: 'live',
                scope,
                filter: 'all',
                limit: 20,
                revision: 1,
                items: kept[who].map(({ kind, title, assetId }, n) => ({
                  savedEntryId: id(700 + n),
                  assetId,
                  assetRevision: 1,
                  savedAt: new Date(Date.now() - n * 60_000).toISOString(),
                  kind,
                  availability: 'available',
                  metadata: { kind, title, summary: 'An authored summary.', language: 'en' },
                })),
                continuation: { status: 'end' },
              },
            };
          case '/v1/social/conversations/react': {
            const target = messages.find((message) => message.messageId === body['messageId']);
            if (target === undefined) return problem;
            const changed = world.react(who, target.sequence, String(body['kind']), Boolean(body['present']));
            return {
              json: {
                ...receipt(body),
                operation: 'message.react',
                messageId: body['messageId'],
                kind: body['kind'],
                present: body['present'],
                changed,
              },
            };
          }
          case '/v1/social/conversations/mark-read': {
            const moved = Number(body['throughSequence']) > readThrough[who];
            readThrough[who] = Math.max(readThrough[who], Number(body['throughSequence']));
            if (moved && sharing[who].shared) sharedThrough[who] = readThrough[who];
            return {
              json: {
                ...receipt(body),
                operation: 'conversation.read',
                requestedThroughSequence: body['throughSequence'],
                acceptedThroughSequence: readThrough[who],
              },
            };
          }
          case '/v1/social/read-receipts':
            return {
              json: {
                version: 'sharing.v1',
                scope,
                readReceiptsRevision: sharing[who].revision,
                shared: sharing[who].shared,
              },
            };
          case '/v1/social/typing':
            return { json: { version: 'sharing.v1', scope, typingRevision: 1, shared: true } };
          case '/v1/social/threads/inbox':
            return {
              json: {
                version: 'content-thread.v1',
                scope,
                readId: body['readId'],
                status: 'ready',
                limit: body['limit'],
                viewRevision: 1,
                items: threads.map(({ name, root, unread }, n) => ({
                  thread: { threadId: id(400 + n), membershipId: id(420 + n), membershipRevision: 1 },
                  name,
                  root: contentOf(root),
                  state: 'joined',
                  ownPersonId: people[who].personId,
                  people: [people[other(who)]],
                  latestMessageSequence: unread,
                  own: { readThroughSequence: 0, muted: false },
                  lastActivityAt: new Date(Date.now() - 86_400_000).toISOString(),
                })),
              },
            };
          case '/v1/social/visits/read':
            return {
              json: {
                version: 'sharing.v1',
                scope,
                target: body['target'],
                capabilities: body['capabilities'],
                ...(universeShared
                  ? {
                      status: 'available',
                      owner: people[other(who)],
                      authority: { pairRevision: 3, publishedProjectionRevision: 1 },
                      projection: { presentation: 'list.v1', systems: [] },
                    }
                  : { status: 'unavailable' }),
              },
            };
          case '/v1/privacy/recording/read':
            return {
              json: {
                version: 'recording-policy.v1',
                ...body,
                scope,
                revision: 0,
                policy: { on: true, generation: 1 },
              },
            };
          default:
            // What else Talk's list reads: rooms, notices and matching, and there is none of it. Unanswered, the list would
            // say that some of it didn't load (D-506).
            return isInboxPath(path) ? { json: emptyInbox(path, body, scope.accountId) } : { status: 404, json: {} };
        }
      };
    },
  };
  return world;
}

export type PairWorld = ReturnType<typeof pairWorld>;

/** Signs the page in as `who` and answers its requests from the shared world. */
export async function servePair(page: Page, world: PairWorld, who: Who, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account: accounts[who], client: 'web', expiresAt: '2099-10-24T00:00:00.000Z' } }),
  );
  const answer = world.handler(who);
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    return route.fulfill(answer(path, (request.postDataJSON() ?? {}) as Record<string, unknown>));
  });
  await answerAccess(page);
}

/** The same, and opens their chat or another address. */
export async function openPair(
  page: Page,
  world: PairWorld,
  who: Who,
  viewport: { width: number; height: number },
  address = pairAddress(who),
) {
  await servePair(page, world, who, viewport);
  await page.goto(address);
}

/** Waits until a piece that pops in, past its own size and back, stands still, so that it can be measured. */
export async function standsStill(piece: Locator) {
  await fadesDone(piece.page());
  await piece.click({ trial: true });
}
