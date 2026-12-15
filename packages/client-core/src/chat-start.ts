import type { DirectConversationRef } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import type { MessageBody } from './conversation-thread';
import { readShareTargets, type ShareTarget } from './friend-choices';
import { outgoingFor } from './outgoing-messages';
import { talkFailure } from './talk-failure';

const VERSION = 'direct-conversation.v1' as const;

/**
 * - `unconfirmed`: no answer came. The chat may be there; trying again sends the same command, so there can't be two.
 * - `unavailable`: the server refused, without a reason.
 * - `failed`: it answered with an error. Trying again may work.
 */
export type ChatStartState = 'idle' | 'starting' | 'unconfirmed' | 'unavailable' | 'failed';

export interface ChatStart {
  readonly getState: () => ChatStartState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Makes the chat and sends these words in it. Gives its reference once it is there, or nothing when it could not be made. */
  readonly start: (text: string) => Promise<DirectConversationRef | undefined>;
}

export interface ChatStartOptions {
  readonly scope: AccountScope;
  readonly friend: Pick<ShareTarget, 'person' | 'pairRevision'>;
  readonly newId: () => string;
  /** The chat is there, or its first message is: what Talk shows is out of date. */
  readonly onTalkChanged?: (() => void) | undefined;
}

/**
 * A chat with a friend that is not there yet (D-506). Nothing is made until the first words are sent, so nobody ever
 * sees an empty chat from somebody who only looked. The words then go like any other message of that chat
 * (`outgoing-messages.ts`), at once and whether or not anybody opens it: somebody who pressed Send and went somewhere
 * else has sent them.
 */
export function createChatStart({ scope, friend, newId, onTalkChanged }: ChatStartOptions): ChatStart {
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
      const still = now?.find(({ person }) => person.personId === friend.person.personId);
      if (now !== undefined && still === undefined) return set('unavailable');
      pairRevision = still?.pairRevision ?? pairRevision;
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
          version: VERSION,
          commandId,
          peerPersonId: friend.person.personId,
          expectedPairRevision: pairRevision,
        });
        if (!scope.active) return undefined;
        const box = outgoingFor<MessageBody>(scope, conversation.conversationId);
        box.sendWith((entry) =>
          scope.api.conversations.send({
            version: VERSION,
            commandId: entry.commandId,
            conversation,
            body: entry.body,
          }),
        );
        onTalkChanged?.();
        void box.send(newId(), { kind: 'text', text }).then(() => {
          if (scope.active) onTalkChanged?.();
        });
        // It stays "starting" until the page has moved on to the chat, so a second press can't send the words twice.
        return conversation;
      } catch (error) {
        await refused(error);
        return undefined;
      }
    },
  };
}
