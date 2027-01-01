import { READ_OWN_STANDING, READ_STANDING, type ReadOwnStanding, type ReadStanding } from '../../access/public.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import {
  CHECK_ASSET_AUDIENCE,
  READ_CONTENT_SEQUENCE,
  READ_CONTENT_SEQUENCES,
  READ_PUBLIC_CONTENT,
  READ_SHAREABLE_CONTENT,
  READ_SCROLL_PLAY_FACTS,
  RESOLVE_SNIPPET_ANCHOR,
  VALIDATE_SNIPPET_ANCHOR,
  type CheckAssetAudience,
  type ReadContentSequence,
  type ReadContentSequences,
  type ReadScrollPlayFacts,
  type ReadPublicContent,
  type ReadShareableContent,
  type ResolveSnippetAnchor,
  type ValidateSnippetAnchor,
} from '../../content/public.js';
import { READ_VISITED_ASSETS, type ReadVisitedAssets } from '../../experience/public.js';
import { gateSnippetAnchors } from '../../messages/public.js';
import { makeConversationCommands } from '../application/conversation-commands.js';
import { makeThreadCommands } from '../application/thread-commands.js';
import { makeThreadReads } from '../application/thread-reads.js';
import { makePlaces } from '../application/thread-places.js';
import { makeThreadCalls } from '../application/thread-calls.js';
import type { ThreadCallPorts, ThreadPorts } from '../application/thread-ports.js';
import { threadIdFor, threadStore } from './postgres-threads.js';
import { placeStore } from './postgres-thread-places.js';
import { callStore } from './postgres-thread-calls.js';
import { makeThreadGuest } from '../application/thread-guest.js';
import { makeRequestFriendshipIfAllowed } from '../application/room-requests.js';
import { makeAnnounceThread, makeReadThreadStanding, sequenceOf } from './postgres-thread-guest.js';
import { makeConversationReads } from '../application/conversation-reads.js';
import { makeContentShares } from '../application/content-shares.js';
import type { ConversationPorts } from '../application/conversation-ports.js';
import { conversationStore } from './postgres-conversations.js';
import { shareStore } from './postgres-shares.js';
import { makeReadRoster } from '../application/rosters.js';
import { makeInvites } from '../application/invites.js';
import { rosterStore } from './postgres-rosters.js';
import { inviteStore } from './postgres-invites.js';
import { rosterCursorCodec } from './roster-cursor.js';
import type {
  FenceAccountPair,
  FenceOwnAccount,
  FencePersonalRecording,
  WithPersonalScope,
} from '../../identity/public.js';
import { FENCE_ACCOUNT_PAIR, FENCE_OWN_ACCOUNT, FENCE_PERSONAL_RECORDING } from '../../identity/public.js';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import { notifyFriendTyping } from '../../../infrastructure/notices/index.js';
import { sharedTransactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { requestHash, type CanonicalJson } from '../../../infrastructure/receipts/index.js';
import { makeReadProfile, makeSetProfile } from '../application/profiles.js';
import {
  makeReadPresencePreference,
  makeReadVisibility,
  makeSetPresencePreference,
  makeSetVisibility,
} from '../application/visibility-settings.js';
import { makeReadOwnReadReceipts, makeSetReadReceipts } from '../application/read-receipts.js';
import { makeSearchTalk, TALK_SEARCH_LIMIT_MS } from '../application/talk-search.js';
import { makeReadOwnTyping, makeSetTyping, makeTellTyping } from '../application/typing.js';
import { makeReadVisit, makeRefreshVisit } from '../application/visit.js';
import type { RefreshPorts, VisibilityPorts } from '../application/visibility-ports.js';
import { READ_GEOGRAPHY_SCENE_INPUT, type ReadGeographySceneInput } from '../../geography/public.js';
import { newOpaqueToken } from './opaque-token.js';
import { recordHeartbeat, visibilityStore } from './postgres-visibility.js';
import {
  readBlockedAmong,
  readBlockersAmong,
  readFriendAccounts,
  readPublicPeople,
  readReportableMessage,
} from './postgres-people.js';
import { tellInboxes } from './inbox-heads.js';
import { makeLookupPerson, makeReadPair } from '../application/lookup-person.js';
import { makePairCommand } from '../application/pairs.js';
import {
  ANNOUNCE_THREAD,
  CONVERSATION_USE_CASES,
  READ_BLOCKED_AMONG,
  READ_BLOCKERS_AMONG,
  READ_REPORTABLE_MESSAGE,
  READ_FRIEND_ACCOUNTS,
  READ_INBOX_REVISION,
  READ_PUBLIC_PEOPLE,
  READ_THREAD_STANDING,
  RECORD_HEARTBEAT,
  TELL_TYPING,
  REFRESH_VISIT_PUBLICATION,
  SOCIAL_USE_CASES,
  TELL_INBOXES,
  REQUEST_FRIENDSHIP_IF_ALLOWED,
  THREAD_GUEST,
  VISIBILITY_USE_CASES,
  THREAD_USE_CASES,
  type ThreadGuest,
  type ConversationUseCases,
  SEARCH_TALK,
  type SearchTalk,
  type ReadInboxRevision,
  type RecordHeartbeat,
  type TellTyping,
  type RefreshVisitPublication,
  type SocialUseCases,
  type VisibilityUseCases,
  type ThreadUseCases,
} from '../public.js';
import { socialStore } from './postgres-store.js';
import { talkSearchStore } from './postgres-talk-search.js';
import type { SocialPorts } from '../application/ports.js';
interface SocialDeps {
  withScope: WithPersonalScope;
  fencePair: FenceAccountPair;
  fenceOwn: FenceOwnAccount;
  now?: () => Date;
  newId?: () => string;
  store?: SocialPorts['store'];
  cursor?: SocialPorts['cursor'];
}

function socialPorts(deps: SocialDeps): SocialPorts {
  return {
    ...deps,
    invites: inviteStore,
    rosters: rosterStore,
    cursor: deps.cursor ?? rosterCursorCodec(),
    secret: () => `ksfi_${randomBytes(32).toString('base64url')}`,
    digest: (secret) => createHash('sha256').update(secret).digest('hex'),
    store: deps.store ?? socialStore,
    visibility: visibilityStore,
    newId: deps.newId ?? uuidv7,
    now: deps.now ?? (() => new Date()),
    hash: (operation, input) => requestHash(operation, input as CanonicalJson),
  };
}

/** Explicit backend use cases; only composition roots choose crypto and database adapters. */
export function socialUseCases(deps: SocialDeps): SocialUseCases {
  const ports = socialPorts(deps);
  return {
    ...makeInvites(ports),
    readFriends: makeReadRoster(ports, false),
    readRequests: makeReadRoster(ports, true),
    readProfile: makeReadProfile(ports),
    setProfile: makeSetProfile(ports),
    lookup: makeLookupPerson(ports),
    readPair: makeReadPair(ports),
    command: makePairCommand(ports),
  };
}

/** Conversations and share links over the same ports; `db` serves only reads for visitors with no account. */
export function conversationUseCases(
  deps: SocialDeps & {
    db: Kysely<Database>;
    readContent: ReadShareableContent;
    readPublicContent: ReadPublicContent;
    readOwnStanding: ReadOwnStanding;
  } & ThreadCallDeps,
): ConversationUseCases & { readonly tellTyping: TellTyping } {
  const shares = shareStore(deps.db, deps.readContent, deps.readPublicContent);
  const ports: ConversationPorts = {
    ...socialPorts(deps),
    conversations: conversationStore(deps.readContent),
    readCallFacts: deps.readCallFacts,
    fenceRecording: deps.fenceRecording,
    shares: {
      ...shares,
      // A link that is private to a conversation is not there for somebody without Talk (D-522), as for somebody who is not in it.
      openMembership: async (scope, ...member) =>
        (await deps.readOwnStanding(scope)).features.talk === 'on'
          ? shares.openMembership(scope, ...member)
          : undefined,
    },
    shareToken: () => `kssh_${randomBytes(32).toString('base64url')}`,
    tellTyping: (lock, signal) => notifyFriendTyping(sharedTransactionOf(lock.shared), signal),
  };
  return {
    tellTyping: makeTellTyping(ports),
    conversations: { ...makeConversationCommands(ports), ...makeConversationReads(ports) },
    shares: makeContentShares(ports),
  };
}

/** Visitor settings, availability preference and the friend visit, over the same ports plus a read of the caller's own Geography. */
export function visibilityUseCases(
  deps: SocialDeps & {
    readGeography: ReadGeographySceneInput;
    readStanding: ReadStanding;
    newPublicId?: () => string;
  },
): VisibilityUseCases {
  const ports: VisibilityPorts = {
    ...socialPorts(deps),
    readStanding: deps.readStanding,
    readGeography: deps.readGeography,
    newPublicId: deps.newPublicId ?? randomUUID,
    newOpaqueToken,
  };
  return {
    readVisibility: makeReadVisibility(ports),
    setVisibility: makeSetVisibility(ports),
    readPresencePreference: makeReadPresencePreference(ports),
    setPresencePreference: makeSetPresencePreference(ports),
    readOwnReadReceipts: makeReadOwnReadReceipts(ports),
    setReadReceipts: makeSetReadReceipts(ports),
    readOwnTyping: makeReadOwnTyping(ports),
    setTyping: makeSetTyping(ports),
    readVisit: makeReadVisit(ports),
  };
}

/** The worker's redraw of a universe's published copy: scope, Geography and ids, and no friendship. */
export function refreshVisitPublication(deps: {
  withScope: WithPersonalScope;
  readGeography: ReadGeographySceneInput;
  now?: () => Date;
  newPublicId?: () => string;
}): RefreshVisitPublication {
  const ports: RefreshPorts = {
    withScope: deps.withScope,
    visibility: visibilityStore,
    readGeography: deps.readGeography,
    newPublicId: deps.newPublicId ?? randomUUID,
    newOpaqueToken,
    now: deps.now ?? (() => new Date()),
  };
  return makeRefreshVisit(ports);
}

interface ThreadDeps extends SocialDeps {
  readContent: ReadShareableContent;
  readSequence: ReadContentSequence;
  readSequences: ReadContentSequences;
  readVisited: ReadVisitedAssets;
  validateSnippet: ValidateSnippetAnchor;
  resolveSnippet: ResolveSnippetAnchor;
}

function threadPorts(deps: ThreadDeps): ThreadPorts {
  return {
    ...socialPorts(deps),
    conversations: conversationStore(deps.readContent),
    threads: threadStore,
    places: placeStore,
    calls: callStore,
    threadIdFor,
    readSequence: deps.readSequence,
    readSequences: deps.readSequences,
    readVisited: deps.readVisited,
    validateSnippet: deps.validateSnippet,
    resolveSnippet: deps.resolveSnippet,
  };
}

/** What the call commands read beyond a thread's own ports: the Scroll's calls and the recording gate (D-083). */
interface ThreadCallDeps {
  readCallFacts: ReadScrollPlayFacts;
  fenceRecording: FencePersonalRecording;
}

/** Content threads over the same ports plus the content and experience reads they need. */
export function threadUseCases(deps: ThreadDeps & ThreadCallDeps): ThreadUseCases {
  const ports: ThreadCallPorts = {
    ...threadPorts(deps),
    readCallFacts: deps.readCallFacts,
    fenceRecording: deps.fenceRecording,
  };
  return { ...makeThreadCommands(ports), ...makeThreadReads(ports), ...makePlaces(ports), ...makeThreadCalls(ports) };
}

/** Finding one's own messages by their words (D-511). `limitMs` is how long the database may look. */
export function searchTalk(deps: {
  withScope: WithPersonalScope;
  fenceOwn: FenceOwnAccount;
  readContent: ReadShareableContent;
  readOwnStanding: ReadOwnStanding;
  limitMs?: number;
}): SearchTalk {
  const conversations = conversationStore(deps.readContent);
  return makeSearchTalk({
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    search: talkSearchStore,
    readOwnStanding: deps.readOwnStanding,
    cards: (scope, refs) => conversations.cards(scope, refs),
    limitMs: deps.limitMs ?? TALK_SEARCH_LIMIT_MS,
  });
}

/** What other modules may do inside a thread, over the same ports (see `ThreadGuest`). */
export function threadGuest(deps: ThreadDeps): ThreadGuest {
  return makeThreadGuest({ ...threadPorts(deps), sequenceOf });
}

/** The inbox revision of one account, read on the pool (the gateway has no scope). */
export function readInboxRevision(db: Kysely<Database>): ReadInboxRevision {
  return async (accountId) => {
    const head = await db
      .selectFrom('social.inbox_heads')
      .select('revision')
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    return Number(head?.revision ?? 0);
  };
}
/** The tokens a thread's dependencies are injected from, in the order `threadDepsOf` takes them. */
const THREAD_INJECTIONS = (tokens: { readonly withPersonalScope: symbol }) => [
  tokens.withPersonalScope,
  FENCE_ACCOUNT_PAIR,
  FENCE_OWN_ACCOUNT,
  READ_SHAREABLE_CONTENT,
  READ_CONTENT_SEQUENCE,
  READ_CONTENT_SEQUENCES,
  READ_VISITED_ASSETS,
  VALIDATE_SNIPPET_ANCHOR,
  RESOLVE_SNIPPET_ANCHOR,
  CHECK_ASSET_AUDIENCE,
  READ_SCROLL_PLAY_FACTS,
  FENCE_PERSONAL_RECORDING,
];

function threadDepsOf(
  withScope: WithPersonalScope,
  fencePair: FenceAccountPair,
  fenceOwn: FenceOwnAccount,
  readContent: ReadShareableContent,
  readSequence: ReadContentSequence,
  readSequences: ReadContentSequences,
  readVisited: ReadVisitedAssets,
  validateSnippet: ValidateSnippetAnchor,
  resolveSnippet: ResolveSnippetAnchor,
  audience: CheckAssetAudience,
  readCallFacts: ReadScrollPlayFacts,
  fenceRecording: FencePersonalRecording,
): ThreadDeps & ThreadCallDeps {
  return {
    withScope,
    fencePair,
    fenceOwn,
    readContent,
    readSequence,
    readSequences,
    readVisited,
    ...gateSnippetAnchors(audience, validateSnippet, resolveSnippet),
    readCallFacts,
    fenceRecording,
  };
}

/**
 * What other modules may do inside a thread: the guest, the standing read and the inbox hint. A
 * process that needs only these (the worker) composes this and not all of `socialProviders`. Needs
 * the content, experience and identity tokens `THREAD_INJECTIONS` names.
 */
export function threadGuestProviders(tokens: { readonly withPersonalScope: symbol; readonly database: symbol }) {
  return [
    {
      provide: THREAD_GUEST,
      inject: THREAD_INJECTIONS(tokens),
      useFactory: (...args: Parameters<typeof threadDepsOf>) => threadGuest(threadDepsOf(...args)),
    },
    {
      provide: READ_THREAD_STANDING,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => makeReadThreadStanding(db),
    },
    {
      provide: ANNOUNCE_THREAD,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => makeAnnounceThread(db),
    },
  ];
}

/** Heartbeats are one statement on the pool: availability is account-keyed and takes no personal root. */
export function heartbeatRecorder(db: Kysely<Database>): RecordHeartbeat {
  return (accountId) => recordHeartbeat(db, accountId);
}

/** The worker's visit refresh, bound to the scope and the geography read the worker already has. */
export function visitRefreshProviders(tokens: { readonly withPersonalScope: symbol }) {
  return [
    {
      provide: REFRESH_VISIT_PUBLICATION,
      inject: [tokens.withPersonalScope, READ_GEOGRAPHY_SCENE_INPUT],
      useFactory: (withScope: WithPersonalScope, readGeography: ReadGeographySceneInput) =>
        refreshVisitPublication({ withScope, readGeography }),
    },
  ];
}

/** The people and friend reads other modules use (idea rooms); every process that composes them binds these. */
export function socialPeopleProviders() {
  return [
    { provide: READ_PUBLIC_PEOPLE, useValue: readPublicPeople },
    { provide: READ_FRIEND_ACCOUNTS, useValue: readFriendAccounts },
    { provide: READ_BLOCKED_AMONG, useValue: readBlockedAmong },
    { provide: READ_BLOCKERS_AMONG, useValue: readBlockersAmong },
    { provide: TELL_INBOXES, useValue: tellInboxes },
    { provide: REQUEST_FRIENDSHIP_IF_ALLOWED, useValue: requestFriendshipIfAllowed },
    { provide: READ_REPORTABLE_MESSAGE, useValue: readReportableMessage },
  ];
}

export function socialProviders(tokens: { readonly withPersonalScope: symbol; readonly database: symbol }) {
  return [
    {
      provide: VISIBILITY_USE_CASES,
      inject: [
        tokens.withPersonalScope,
        FENCE_ACCOUNT_PAIR,
        FENCE_OWN_ACCOUNT,
        READ_GEOGRAPHY_SCENE_INPUT,
        READ_STANDING,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fencePair: FenceAccountPair,
        fenceOwn: FenceOwnAccount,
        readGeography: ReadGeographySceneInput,
        readStanding: ReadStanding,
      ) => visibilityUseCases({ withScope, fencePair, fenceOwn, readGeography, readStanding }),
    },
    {
      provide: RECORD_HEARTBEAT,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => heartbeatRecorder(db),
    },
    {
      provide: CONVERSATION_USE_CASES,
      inject: [
        tokens.withPersonalScope,
        FENCE_ACCOUNT_PAIR,
        FENCE_OWN_ACCOUNT,
        tokens.database,
        READ_SHAREABLE_CONTENT,
        READ_PUBLIC_CONTENT,
        READ_SCROLL_PLAY_FACTS,
        FENCE_PERSONAL_RECORDING,
        READ_OWN_STANDING,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fencePair: FenceAccountPair,
        fenceOwn: FenceOwnAccount,
        db: Kysely<Database>,
        readContent: ReadShareableContent,
        readPublicContent: ReadPublicContent,
        readCallFacts: ReadScrollPlayFacts,
        fenceRecording: FencePersonalRecording,
        readOwnStanding: ReadOwnStanding,
      ) =>
        conversationUseCases({
          withScope,
          fencePair,
          fenceOwn,
          db,
          readContent,
          readPublicContent,
          readCallFacts,
          fenceRecording,
          readOwnStanding,
        }),
    },
    {
      provide: TELL_TYPING,
      inject: [CONVERSATION_USE_CASES],
      useFactory: (useCases: ReturnType<typeof conversationUseCases>) => useCases.tellTyping,
    },
    {
      provide: THREAD_USE_CASES,
      inject: THREAD_INJECTIONS(tokens),
      useFactory: (...args: Parameters<typeof threadDepsOf>) => threadUseCases(threadDepsOf(...args)),
    },
    {
      provide: SEARCH_TALK,
      inject: [tokens.withPersonalScope, FENCE_OWN_ACCOUNT, READ_SHAREABLE_CONTENT, READ_OWN_STANDING],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readContent: ReadShareableContent,
        readOwnStanding: ReadOwnStanding,
      ) => searchTalk({ withScope, fenceOwn, readContent, readOwnStanding }),
    },
    ...socialPeopleProviders(),
    ...threadGuestProviders(tokens),
    {
      provide: READ_INBOX_REVISION,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => readInboxRevision(db),
    },
    {
      provide: SOCIAL_USE_CASES,
      inject: [tokens.withPersonalScope, FENCE_ACCOUNT_PAIR, FENCE_OWN_ACCOUNT],
      useFactory: (withScope: WithPersonalScope, fencePair: FenceAccountPair, fenceOwn: FenceOwnAccount) =>
        socialUseCases({ withScope, fencePair, fenceOwn }),
    },
  ];
}
export { readBlockedAmong, readBlockersAmong, readFriendAccounts, readPublicPeople } from './postgres-people.js';
export { tellInboxes } from './inbox-heads.js';

/**
 * Opens a friend request along with another module's command, when the rules allow it (see `RequestFriendshipIfAllowed`). Over the
 * module's own store, like the people and block reads.
 */
export const requestFriendshipIfAllowed = makeRequestFriendshipIfAllowed({ store: socialStore, newId: uuidv7 });
export { socialStore, privatePairId } from './postgres-store.js';
export type { SocialPorts } from '../application/ports.js';
export { socialOldScrollRemoval } from './old-scroll-removal.js';
