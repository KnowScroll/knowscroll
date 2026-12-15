import type { MessageReactionKind } from '@knowscroll/contracts';

/** A reaction the person just put on a message (`present`) or took off, shown over what the server last said. */
export interface ReactionWish {
  readonly messageId: string;
  readonly kind: MessageReactionKind;
  readonly present: boolean;
}

export interface ReactionWishes {
  /**
   * Shows the wish at once and tells the server. Tapping again before it answered only changes the wish: the server is
   * asked for one thing at a time, and the last tap wins. Rejects when the server said no; what it has is shown again.
   */
  readonly wish: (wish: ReactionWish) => Promise<void>;
}

const keyOf = (wish: ReactionWish): string => `${wish.messageId} ${wish.kind}`;

export function createReactionWishes(options: {
  readonly send: (wish: ReactionWish) => Promise<unknown>;
  /** Reads the chat on, so the message comes back with what was kept. The wish is shown until then. */
  readonly settled: () => Promise<void>;
  readonly changed: (wishes: readonly ReactionWish[]) => void;
}): ReactionWishes {
  const wishes = new Map<string, ReactionWish>();
  const asking = new Set<string>();
  const changed = () => options.changed([...wishes.values()]);

  return {
    async wish(first) {
      const key = keyOf(first);
      wishes.set(key, first);
      changed();
      if (asking.has(key)) return;
      asking.add(key);
      try {
        let asked: ReactionWish;
        do {
          asked = wishes.get(key) ?? first;
          await options.send(asked);
          if (wishes.get(key)?.present === asked.present) await options.settled();
        } while (wishes.get(key)?.present !== asked.present);
      } finally {
        asking.delete(key);
        wishes.delete(key);
        changed();
      }
    },
  };
}
