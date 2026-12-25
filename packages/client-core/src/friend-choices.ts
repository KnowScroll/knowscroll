import type { DirectConversationRef, PublicPersonRef } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';

const FRIEND_PAGES_VERSION = 'friend-pages.v2' as const;
const CONVERSATIONS_VERSION = 'direct-conversation.v1' as const;
const FRIENDS_PAGE = 50;
const MAX_FRIEND_PAGES = 4;

/** A friend the person can write to, with the open conversation when there is one. */
export interface ShareTarget {
  readonly person: PublicPersonRef;
  readonly conversation: DirectConversationRef | undefined;
  /** The friendship revision the person's view holds; starting a conversation needs it. */
  readonly pairRevision: number;
}

/**
 * The person's friends, the people they talk to first (newest activity first), then the rest. A failed request throws; the caller
 * classifies it with `talkFailure`. Reading the list tells nobody anything and records nothing about anyone.
 */
export async function readShareTargets(scope: AccountScope, newId: () => string): Promise<readonly ShareTarget[]> {
  const conversations = new Map<string, DirectConversationRef>();
  const inbox = await scope.api.conversations.inbox({ version: CONVERSATIONS_VERSION, readId: newId(), limit: 50 });
  if (inbox.status === 'ready')
    for (const item of inbox.items) if (item.ended !== true) conversations.set(item.peer.personId, item.conversation);
  const friends = new Map<string, ShareTarget>();
  let cursor: Parameters<typeof scope.api.friendPages.friends>[0]['cursor'];
  for (let pages = 0; pages < MAX_FRIEND_PAGES; pages++) {
    const page = await scope.api.friendPages.friends({
      version: FRIEND_PAGES_VERSION,
      requestId: newId(),
      filter: 'friends',
      limit: FRIENDS_PAGE,
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const item of page.items)
      if (item.state === 'friends')
        friends.set(item.peer.personId, {
          person: item.peer,
          conversation: conversations.get(item.peer.personId),
          pairRevision: item.pairRevision,
        });
    cursor = page.next;
    if (cursor === undefined) break;
  }
  const recent = [...conversations.keys()].flatMap((personId) => friends.get(personId) ?? []);
  return [...recent, ...[...friends.values()].filter((friend) => friend.conversation === undefined)];
}

/** The people a person may choose among, for any screen that picks friends (a thread, a private room). */
export interface FriendChoices {
  readonly items: readonly PublicPersonRef[];
  /** How many of the first `items` the person already talks to ("Recent"); the rest are other friends. */
  readonly recentCount: number;
}

/** The same friends as plain people. */
export async function readFriendChoices(scope: AccountScope, newId: () => string): Promise<FriendChoices> {
  const targets = await readShareTargets(scope, newId);
  return {
    items: targets.map(({ person }) => person),
    recentCount: targets.filter(({ conversation }) => conversation !== undefined).length,
  };
}
