/** Messages that a chat doesn't have between a place far back and the newest ones: after one of them, and before another. */
export interface Hole {
  readonly after: number;
  readonly before: number;
}

/** Whether this message is one of the missing ones. */
export const isMissing = (sequence: number, gap: Hole | undefined): boolean =>
  gap !== undefined && sequence > gap.after && sequence < gap.before;

/**
 * The first message after a place in the chat, for a line that stands above it ("New since you were here"). None while messages
 * are missing between the two: the line would stand in the wrong place.
 */
export function firstAfter(
  messages: readonly { readonly sequence: number }[],
  sequence: number | undefined,
  gap: Hole | undefined,
): number | undefined {
  if (sequence === undefined || isMissing(sequence + 1, gap)) return undefined;
  return messages.find((message) => message.sequence > sequence)?.sequence;
}

/** The way to a message that isn't held: page by page further back, or into the hole when it is missing there. */
export function towards(
  chat: {
    readonly getState: () => { readonly hasOlder: boolean; readonly gap: Hole | undefined };
    readonly loadOlder: () => Promise<void>;
    readonly loadBetween: () => Promise<void>;
  },
  sequence: number,
): { readonly hasOlder: () => boolean; readonly loadOlder: () => Promise<void> } {
  const missing = () => isMissing(sequence, chat.getState().gap);
  return {
    hasOlder: () => missing() || chat.getState().hasOlder,
    loadOlder: () => (missing() ? chat.loadBetween() : chat.loadOlder()),
  };
}
