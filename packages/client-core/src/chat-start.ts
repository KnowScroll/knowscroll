import type { DirectConversationRef } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import type { MessageBody } from './conversation-thread';
import { readShareTargets, type ShareTarget } from './friend-choices';
import { outgoingFor } from './outgoing-messages';
import { talkFailure } from './talk-failure';

/**
 * - `unconfirmed`: no answer came. The chat may be there; trying again sends the same command, so there can't be two.
 * - `unavailable`: the server refused, without a reason.
 * - `failed`: it answered with an error. Trying again may work.
 */
export type ChatStartState = 'idle' | 'starting' | 'unconfirmed' | 'unavailable' | 'failed';

export interface ChatStart {
  readonly getState: () => ChatStartState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Makes the chat and leaves these words in it. Gives its reference, or nothing when it could not be made. */
  readonly start: (text: string) => Promise<DirectConversationRef | undefined>;
}

export interface ChatStartOptions {
  readonly scope: AccountScope;
  readonly friend: Pick<ShareTarget, 'person' | 'pairRevision'>;
  readonly newId: () => string;
}

/**
 * A chat with a friend that is not there yet (D-506). Nothing is made until the first words are sent, so nobody ever
 * sees an empty chat from somebody who only looked. The words then go like any other message of that chat
 * (`outgoing-messages.ts`): they are left in its box, and it sends them when it opens.
 */
export function createChatStart({ scope, friend, newId }: ChatStartOptions): ChatStart {
  const listeners = new Set<() => void>();
  let state: ChatStartState = 'idle';
  let { pairRevision } = friend;
  let commandId: string | undefined;

  function set(next: ChatStartState): void {
    if (!scope.active) return;
    state = next;
    for (const listener of [...listeners]) listener();
  }

  async function refused(error: unknown): Promise<void> {
    const kind = talkFailure(error);
    if (kind === 'ended') return;
    if (kind === 'unavailable' || kind === 'stale') commandId = undefined;
    if (kind === 'stale') {
      // The friendship changed since it was read: the next try goes with what it is now.
      const now = await readShareTargets(scope, newId).catch(() => undefined);
      pairRevision =
        now?.find(({ person }) => person.personId === friend.person.personId)?.pairRevision ?? pairRevision;
    }
    set(kind === 'offline' ? 'unconfirmed' : kind === 'unavailable' ? 'unavailable' : 'failed');
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async start(words) {
      const text = words.trim();
      if (text === '' || state === 'starting') return undefined;
      set('starting');
      try {
        commandId ??= newId();
        const { conversation } = await scope.api.conversations.start({
          version: 'direct-conversation.v1',
          commandId,
          peerPersonId: friend.person.personId,
          expectedPairRevision: pairRevision,
        });
        if (!scope.active) return undefined;
        outgoingFor<MessageBody>(scope, conversation.conversationId).leave(newId(), { kind: 'text', text });
        // It stays "starting" until the page has moved on to the chat, so a second press can't leave the words twice.
        return conversation;
      } catch (error) {
        await refused(error);
        return undefined;
      }
    },
  };
}
