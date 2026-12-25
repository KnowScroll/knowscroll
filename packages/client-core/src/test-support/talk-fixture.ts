/**
 * A labelled in-memory Talk server for client-core tests: one conversation, a friends roster and
 * share links, answering with contract-shaped JSON through a scope's `fetch`. It keeps the real
 * server's rules that the clients depend on (gapless sequences, idempotent commands, cursors,
 * tombstones that replace a message) and nothing else. Never product data.
 */
import { compareReactionKinds, MESSAGE_REACTION_KINDS } from '@knowscroll/contracts';
import { createAccountScope, memoryStore, type AccountScope } from '../account-scope';

export const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'talk@fixture.test' };
export const me = { kind: 'person' as const, personId: id(10), handle: 'fixture.me', displayName: 'Asha fixture' };
export const peer = { kind: 'person' as const, personId: id(11), handle: 'fixture.ravi', displayName: 'Ravi fixture' };
export const conversation = { conversationId: id(20), membershipId: id(21), membershipRevision: 1 };
/** The thread "Explore with friends" creates in the fixture. */
export const createdThread = { threadId: id(60), membershipId: id(61), membershipRevision: 1 };
/** The thread a fixture invitation opens. */
export const invitedThread = { threadId: id(70), membershipId: id(71), membershipRevision: 1 };
const scopeEnvelope = { accountId: account.accountId, privacyEpoch: 1 };

type Body = Record<string, unknown>;
interface StoredMessage {
  sequence: number;
  changeSequence: number;
  messageId: string;
  author: typeof me | typeof peer | null;
  text: string | null;
  content: { assetId: string; assetRevision: number } | null;
  note: string | null;
  /** The sequence of the message this one answers. */
  replyTo: number | null;
  reactions: { kind: string; by: 'me' | 'peer' }[];
}

export type Failure = 'network' | 'unavailable' | 'stale' | 'server' | 'lost_response';

export interface KeptWork {
  readonly assetId: string;
  readonly kind: 'reel' | 'scroll';
  readonly title: string;
}

export function talkServer() {
  const messages: StoredMessage[] = [];
  const commands = new Map<string, unknown>();
  const requests: { path: string; body: Body }[] = [];
  const failures = new Map<string, Failure[]>();
  const holds = new Map<string, Promise<void>>();
  let friends = true;
  const shares = new Map<string, { target: unknown; revoked: boolean; createdBy: string }>();
  let changeCounter = 0;
  let ended = false;
  let closed = false;
  let peerDeleted = false;
  let readThrough = 0;
  /** How far the peer has read, while the server may say so (both share, D-066); undefined says nothing. */
  let peerRead: number | undefined;
  let muted = false;
  let availability: Body = { state: 'unknown' };
  let tokenCounter = 0;
  let invitation: { readonly name: string } | undefined;
  let universeShared = false;
  let joined: { readonly name: string } | undefined;
  const invitationAnswers: unknown[] = [];
  const token = () => `kssh_${String(++tokenCounter).padStart(43, 'T')}`;

  const shownPeer = () =>
    peerDeleted ? { kind: 'person', personId: id(0), handle: 'deleted.account', displayName: 'Deleted account' } : peer;
  const quoteOf = (sequence: number) => {
    const original = messages.find((candidate) => candidate.sequence === sequence)!;
    return {
      messageId: original.messageId,
      sequence,
      original:
        original.author === null
          ? { status: 'unavailable' }
          : { status: 'available', author: original.author, preview: original.text ?? original.note ?? '' },
    };
  };
  /** Like the server, only the five for a page that does not say it can draw any other (D-516). */
  const reactionsOf = (message: StoredMessage, emoji: boolean) => {
    const kinds = [...new Set(message.reactions.map(({ kind }) => kind))]
      .filter((kind) => emoji || (MESSAGE_REACTION_KINDS as readonly string[]).includes(kind))
      .sort(compareReactionKinds)
      .map((kind) => {
        const by = message.reactions.filter((reaction) => reaction.kind === kind);
        return {
          kind,
          mine: by.some((reaction) => reaction.by === 'me'),
          people: by.map((r) => (r.by === 'me' ? me : peer)),
        };
      });
    return kinds.length === 0 ? {} : { reactions: kinds };
  };
  const view = (message: StoredMessage, body: Body) =>
    message.author === null
      ? { messageId: message.messageId, sequence: message.sequence, status: 'unavailable' }
      : {
          messageId: message.messageId,
          sequence: message.sequence,
          status: 'available',
          author: message.author,
          recordedAt: '2026-10-24T08:00:00.000Z',
          ...(message.replyTo === null ? {} : { replyTo: quoteOf(message.replyTo) }),
          ...reactionsOf(message, body['emojiReactions'] === true),
          body:
            message.text !== null
              ? { kind: 'text', text: message.text }
              : {
                  kind: 'content',
                  content: {
                    status: 'available',
                    target: message.content,
                    metadata: metadataOf(message.content?.assetId),
                  },
                  ...(message.note === null ? {} : { note: message.note }),
                },
        };
  /** What the person has in Keep. */
  let kept: readonly KeptWork[] = [];
  const metadataOf = (assetId: string | undefined) => {
    const work = kept.find((one) => one.assetId === assetId);
    return {
      kind: work?.kind ?? 'reel',
      title: work?.title ?? 'What one answer costs to serve',
      summary: 'Tokens.',
      language: 'en',
    };
  };
  const cursor = (prefix: string, value: number) => `${prefix}_${'A'.repeat(25)}${String(value)}`;
  const parseCursor = (token: string) => Number(token.replace(/^[a-z0-9]+_A*/, ''));
  const problem = (status: number, code: string) =>
    new Response(JSON.stringify({ type: `https://knowscroll.space/problems/${code}`, title: code, status, code }), {
      status,
      headers: { 'content-type': 'application/problem+json' },
    });

  function add(
    author: StoredMessage['author'],
    input: { text?: string; content?: StoredMessage['content']; note?: string; replyTo?: number },
  ) {
    const sequence = messages.length + 1;
    const message: StoredMessage = {
      sequence,
      changeSequence: ++changeCounter,
      messageId: id(1000 + sequence),
      author,
      text: input.text ?? null,
      content: input.content ?? null,
      note: input.note ?? null,
      replyTo: input.replyTo ?? null,
      reactions: [],
    };
    messages.push(message);
    return message;
  }

  function handle(path: string, body: Body): unknown {
    const base = { version: 'direct-conversation.v1', scope: scopeEnvelope };
    switch (path) {
      case '/v1/social/conversations/read':
        return {
          ...base,
          readId: body['readId'],
          status: 'ready',
          conversation,
          peer: shownPeer(),
          own: { readThroughSequence: readThrough, muted },
          ...(peerRead === undefined || ended ? {} : { peerRead: { throughSequence: peerRead } }),
          ...(ended ? { ended: true } : {}),
          latestMessageSequence: messages.length,
          messages: messages.slice(-Number(body['limit'])).map((message) => view(message, body)),
          limit: body['limit'],
          history:
            messages.length > Number(body['limit'])
              ? { kind: 'more', cursor: cursor('kch1', messages.length - Number(body['limit']) + 1) }
              : { kind: 'end' },
          catchUpCursor: cursor('kcc1', changeCounter),
        };
      case '/v1/social/conversations/history': {
        const before = parseCursor(String(body['cursor']));
        const page = messages.filter((message) => message.sequence < before).slice(-Number(body['limit']));
        return {
          ...base,
          readId: body['readId'],
          status: 'ready',
          conversation,
          limit: body['limit'],
          requestCursor: body['cursor'],
          messages: page.map((message) => view(message, body)),
          continuation:
            page[0] && page[0].sequence > 1
              ? { kind: 'more', cursor: cursor('kch1', page[0].sequence) }
              : { kind: 'end' },
          ...(before > messages.length ? {} : { newer: cursor('kch1', before + Number(body['limit'])) }),
        };
      }
      // Newest first, like the server; the words are plain ones, in any case.
      case '/v1/social/search': {
        const asked = { version: 'talk-search.v1', readId: body['readId'], scope: scopeEnvelope };
        const words = String(body['words']).toLowerCase();
        const here = body['within'] === undefined || body['within'] === conversation.conversationId;
        const hits = messages
          .filter((message) => here && message.author !== null)
          .filter((message) => (message.text ?? message.note ?? '').toLowerCase().includes(words))
          .toReversed();
        const from = typeof body['cursor'] === 'string' ? parseCursor(body['cursor']) : 0;
        const limit = Number(body['limit']);
        return {
          ...asked,
          status: 'ready',
          limit,
          items: hits.slice(from, from + limit).map((message) => ({
            place: { kind: 'direct', conversation, peer: shownPeer() },
            messageId: message.messageId,
            sequence: message.sequence,
            author: message.author,
            mine: message.author === me,
            recordedAt: '2026-10-24T08:00:00.000Z',
            excerpt: message.text ?? message.note,
            around: cursor('kch1', message.sequence + 25),
          })),
          continuation:
            hits.length > from + limit ? { kind: 'more', cursor: cursor('kts1', from + limit) } : { kind: 'end' },
        };
      }
      case '/v1/social/conversations/changes': {
        const after = parseCursor(String(body['cursor']));
        if (after > changeCounter)
          return { ...base, readId: body['readId'], status: 'refresh_required', requestCursor: body['cursor'] };
        const page = messages
          .filter((message) => message.changeSequence > after)
          .sort((a, b) => a.changeSequence - b.changeSequence)
          .slice(0, Number(body['limit']));
        const last = page.at(-1)?.changeSequence ?? after;
        return {
          ...base,
          readId: body['readId'],
          status: 'ready',
          conversation,
          limit: body['limit'],
          requestCursor: body['cursor'],
          ...(ended ? { ended: true } : {}),
          ...(peerRead === undefined || ended ? {} : { peerRead: { throughSequence: peerRead } }),
          fromChangeSequence: after,
          throughChangeSequence: changeCounter,
          changes: page.map((message) => ({ changeSequence: message.changeSequence, message: view(message, body) })),
          continuation:
            last < changeCounter
              ? { kind: 'more', cursor: cursor('kcc1', last) }
              : { kind: 'caught_up', cursor: cursor('kcc1', changeCounter) },
        };
      }
      case '/v1/social/conversations/send': {
        const key = `send:${String(body['commandId'])}`;
        if (closed) return problem(404, 'SHARING_UNAVAILABLE');
        const replay = commands.get(key);
        if (replay) return { ...(replay as Body), replayed: true };
        const sent = body['body'] as { kind: string; text?: string; target?: StoredMessage['content']; note?: string };
        const answered =
          body['replyTo'] === undefined
            ? undefined
            : messages.find((candidate) => candidate.messageId === body['replyTo'] && candidate.author !== null);
        if (body['replyTo'] !== undefined && answered === undefined) return problem(404, 'SHARING_UNAVAILABLE');
        const message = add(
          me,
          sent.kind === 'text'
            ? { text: sent.text!, ...(answered ? { replyTo: answered.sequence } : {}) }
            : {
                content: sent.target!,
                ...(sent.note ? { note: sent.note } : {}),
                ...(answered ? { replyTo: answered.sequence } : {}),
              },
        );
        const acceptance = {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.send',
          conversation,
          messageId: message.messageId,
          messageSequence: message.sequence,
          sent: sent.kind === 'text' ? { kind: 'text' } : { kind: 'content', target: sent.target },
        };
        commands.set(key, acceptance);
        return acceptance;
      }
      case '/v1/saved':
        return {
          pagination: 'saved-page.v1',
          consistency: 'live',
          scope: { accountId: account.accountId, privacyEpoch: account.privacyEpoch },
          filter: 'all',
          limit: 20,
          revision: 1,
          items: kept.map(({ assetId, kind }, n) => ({
            savedEntryId: id(700 + n),
            assetId,
            assetRevision: 1,
            savedAt: '2026-10-24T08:00:00.000Z',
            kind,
            availability: 'available',
            metadata: metadataOf(assetId),
          })),
          continuation: { status: 'end' },
        };
      case '/v1/social/conversations/react': {
        const target = messages.find(
          (candidate) => candidate.messageId === body['messageId'] && candidate.author !== null,
        );
        if (closed || target === undefined) return problem(404, 'SHARING_UNAVAILABLE');
        const held = target.reactions.some((reaction) => reaction.kind === body['kind'] && reaction.by === 'me');
        const changed = held !== body['present'];
        if (changed) {
          target.reactions = body['present']
            ? [...target.reactions, { kind: String(body['kind']), by: 'me' }]
            : target.reactions.filter((reaction) => !(reaction.kind === body['kind'] && reaction.by === 'me'));
          target.changeSequence = ++changeCounter;
        }
        return {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'message.react',
          conversation,
          messageId: body['messageId'],
          kind: body['kind'],
          present: body['present'],
          changed,
        };
      }
      case '/v1/social/conversations/mark-read':
        readThrough = Math.max(readThrough, Number(body['throughSequence']));
        return {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'conversation.read',
          conversation,
          requestedThroughSequence: body['throughSequence'],
          acceptedThroughSequence: readThrough,
        };
      case '/v1/social/conversations/mute':
        muted = Boolean(body['muted']);
        return {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'conversation.mute',
          conversation,
          muted,
        };
      case '/v1/social/conversations/leave':
        return {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'conversation.leave',
          conversation,
        };
      case '/v1/social/conversations/inbox':
        return {
          ...base,
          readId: body['readId'],
          status: 'ready',
          limit: body['limit'],
          viewRevision: 1,
          items: messages.length
            ? [
                {
                  conversation,
                  peer,
                  latestMessageSequence: messages.length,
                  own: { readThroughSequence: readThrough, muted },
                  ...(ended ? { ended: true } : {}),
                  lastMessage: view(messages.at(-1)!, body),
                },
              ]
            : [],
          continuation: { kind: 'end' },
        };
      // This person is in no room.
      case '/v1/rooms/list':
        return { version: 'rooms.v1', readId: body['readId'], scope: scopeEnvelope, status: 'ready', items: [] };
      case '/v1/social/threads/inbox':
        return {
          version: 'content-thread.v1',
          readId: body['readId'],
          scope: scopeEnvelope,
          status: 'ready',
          limit: body['limit'],
          viewRevision: 1,
          items: [
            ...(joined === undefined
              ? []
              : [
                  {
                    thread: createdThread,
                    name: joined.name,
                    root: { status: 'unavailable', target: { assetId: id(501), assetRevision: 1 } },
                    state: 'joined',
                    ownPersonId: me.personId,
                    people: [peer],
                    latestMessageSequence: 0,
                    own: { readThroughSequence: 0, muted: false },
                    lastActivityAt: '2026-10-25T08:00:00.000Z',
                  },
                ]),
            ...(invitation === undefined
              ? []
              : [
                  {
                    thread: invitedThread,
                    name: invitation.name,
                    root: {
                      status: 'available',
                      target: { assetId: id(500), assetRevision: 1 },
                      metadata: { kind: 'reel', title: 'What one answer costs to serve', summary: '', language: 'en' },
                    },
                    state: 'invited',
                    ownPersonId: me.personId,
                    people: [peer],
                    latestMessageSequence: 0,
                    own: { readThroughSequence: 0, muted: false },
                    lastActivityAt: '2026-10-24T08:00:00.000Z',
                  },
                ]),
          ],
        };
      case '/v1/social/threads/respond':
        invitationAnswers.push(body['response']);
        invitation = undefined;
        return {
          version: 'content-thread.v1',
          scope: scopeEnvelope,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'thread.respond',
          response: body['response'],
          thread: invitedThread,
        };
      case '/v1/social/conversations/start': {
        const key = `start:${String(body['commandId'])}`;
        const replay = commands.get(key);
        const acceptance = replay ?? {
          ...base,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'conversation.start',
          conversation,
          peerPersonId: body['peerPersonId'],
        };
        commands.set(key, acceptance);
        return replay ? { ...(replay as Body), replayed: true } : acceptance;
      }
      case '/v1/social/threads/create': {
        const key = `thread:${String(body['commandId'])}`;
        const replay = commands.get(key);
        const acceptance = replay ?? {
          version: 'content-thread.v1',
          scope: scopeEnvelope,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'thread.create',
          thread: createdThread,
        };
        commands.set(key, acceptance);
        return replay ? { ...(replay as Body), replayed: true } : acceptance;
      }
      case '/v1/social/friends/page':
        return {
          version: 'friend-pages.v2',
          requestId: body['requestId'],
          scope: scopeEnvelope,
          filter: 'friends',
          snapshotRevision: 1,
          items: friends ? [{ state: 'friends', peer, pairRevision: 3, availability }] : [],
        };
      case '/v1/social/pairs/read':
        return {
          version: 'sharing.v1',
          scope: scopeEnvelope,
          status: 'available',
          pair: { state: 'friends', peer, pairRevision: 3, availability: { state: 'unknown' } },
        };
      case '/v1/social/visits/read': {
        const answer = {
          version: 'sharing.v1',
          scope: scopeEnvelope,
          target: body['target'],
          capabilities: body['capabilities'],
        };
        if (!universeShared) return { ...answer, status: 'unavailable' };
        return {
          ...answer,
          status: 'available',
          owner: peer,
          authority: { pairRevision: 3, publishedProjectionRevision: 1 },
          projection: { presentation: 'list.v1', systems: [] },
        };
      }
      case '/v1/social/friends/block':
        closed = true;
        return {
          version: 'sharing.v1',
          scope: scopeEnvelope,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'friend.block',
          peerPersonId: body['peerPersonId'],
          basePairRevision: body['expectedPairRevision'],
          acceptedPairRevision: Number(body['expectedPairRevision']) + 1,
        };
      case '/v1/social/content-shares/create': {
        const key = `share:${String(body['commandId'])}`;
        const replay = commands.get(key) as { acceptance: Body } | undefined;
        if (replay)
          return { acceptance: { ...replay.acceptance, replayed: true }, delivery: { status: 'unavailable' } };
        const shareId = id(3000 + shares.size);
        const acceptance = {
          version: 'content-share.v1',
          scope: scopeEnvelope,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          shareId,
          operation: 'content-share.create',
          target: body['target'],
          audience: body['audience'],
          expiresAt: '2026-11-23T08:00:00.000Z',
        };
        shares.set(shareId, { target: body['target'], revoked: false, createdBy: String(body['commandId']) });
        commands.set(key, { acceptance });
        return { acceptance, delivery: { status: 'available', token: token() } };
      }
      case '/v1/social/content-shares/revoke': {
        const share = shares.get(String(body['shareId']));
        if (!share) return problem(404, 'SHARING_UNAVAILABLE');
        share.revoked = true;
        return {
          version: 'content-share.v1',
          scope: scopeEnvelope,
          commandId: body['commandId'],
          recordedAt: '2026-10-24T08:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          shareId: body['shareId'],
          operation: 'content-share.revoke',
        };
      }
      case '/v1/social/content-shares/list':
        return {
          version: 'content-share.v1',
          readId: body['readId'],
          scope: scopeEnvelope,
          items: [...shares.entries()]
            .filter(([, share]) => !share.revoked)
            .map(([shareId, share]) => ({
              shareId,
              target: share.target,
              audience: { kind: 'public_metadata' },
              createdAt: '2026-10-24T08:00:00.000Z',
              expiresAt: '2026-11-23T08:00:00.000Z',
              content: {
                status: 'available',
                target: share.target,
                metadata: { kind: 'reel', title: 'What one answer costs to serve', summary: 'Tokens.', language: 'en' },
              },
            })),
        };
      default:
        return problem(404, 'NOT_FOUND');
    }
  }

  const scope: AccountScope = createAccountScope({
    account: { ...account },
    baseUrl: 'https://talk.fixture.test',
    authorization: () => undefined,
    store: memoryStore(),
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const body = request.method === 'GET' ? {} : ((await request.json()) as Body);
      requests.push({ path, body });
      await holds.get(path);
      const failure = failures.get(path)?.shift();
      if (failure === 'network') throw new TypeError('fetch failed');
      if (failure === 'unavailable') return problem(404, 'SHARING_UNAVAILABLE');
      if (failure === 'stale') return problem(409, 'SHARING_REVISION_STALE');
      if (failure === 'server') return problem(500, 'INTERNAL');
      const answer = handle(path, body);
      if (failure === 'lost_response') throw new TypeError('fetch failed');
      return answer instanceof Response ? answer : Response.json(answer);
    },
  });

  return {
    scope,
    requests,
    /** The next request to `path` fails this way. `lost_response` is handled by the server, then the answer is lost. */
    /** The friend shows the word to friends (a lease of a minute); without it the server answers `unknown`. */
    peerShowsAvailability(state: 'online' | 'recently_active') {
      availability = { state, expiryRevision: 1, validForMs: 60_000 };
    },
    failNext(path: string, ...kinds: Failure[]) {
      failures.set(path, [...(failures.get(path) ?? []), ...kinds]);
    },
    /** Requests to `path` wait until the function it gives is called. */
    holdNext(path: string): () => void {
      let release = (): void => undefined;
      holds.set(path, new Promise((resolve) => (release = resolve)));
      return () => {
        holds.delete(path);
        release();
      };
    },
    /** The two are no longer friends. */
    endFriendship() {
      friends = false;
    },
    /** The peer invites the person to a thread; Talk lists it as a card until it is answered. */
    inviteToThread(name: string) {
      invitation = { name };
    },
    /** Both are in this thread already; Talk lists it. */
    bothInThread(name: string) {
      joined = { name };
    },
    /** The person has these in Keep, the newest first. */
    keeps(works: readonly KeptWork[]) {
      kept = works;
    },
    /** The peer lets this person visit their universe; without it a visit is refused. */
    peerSharesUniverse() {
      universeShared = true;
    },
    /** What the person answered to invitations, in order. */
    invitationAnswers: () => [...invitationAnswers],
    /** The peer writes a message, optionally answering the one with this sequence. */
    peerSays: (text: string, replyTo?: number) => add(peer, { text, ...(replyTo === undefined ? {} : { replyTo }) }),
    /** The peer puts a reaction on a message; it comes back through catch-up with a new change number. */
    peerReacts(sequence: number, kind: string) {
      const message = messages.find((candidate) => candidate.sequence === sequence)!;
      message.reactions.push({ kind, by: 'peer' });
      message.changeSequence = ++changeCounter;
    },
    /** The peer has read to this message and both share, so reads carry it (no change number moves). Undefined hides it. */
    peerReadsThrough(sequence: number | undefined) {
      peerRead = sequence;
    },
    /** How far this person has read, as the server holds it (their own position, set by mark-read). */
    readThrough: () => readThrough,
    reactionsOn: (sequence: number) => messages.find((candidate) => candidate.sequence === sequence)?.reactions ?? [],
    /** The server turns a message into a tombstone with a new change number. */
    tombstone(sequence: number) {
      const message = messages.find((candidate) => candidate.sequence === sequence)!;
      message.author = null;
      message.text = null;
      message.content = null;
      message.note = null;
      message.changeSequence = ++changeCounter;
    },
    peerLeaves() {
      ended = true;
      closed = true;
    },
    /** The other person's account is deleted: the thread is closed and they read as "Deleted account". */
    peerDeletes() {
      ended = true;
      closed = true;
      peerDeleted = true;
    },
    messageCount: () => messages.length,
    sharesOf: () => [...shares.entries()],
    sendsReceived: () => requests.filter((request) => request.path.endsWith('/conversations/send')).length,
    storedTexts: () => messages.map((message) => message.text),
  };
}
