/** What a member wants to be told about a room: every message, only a mention of them, or nothing. */
export type NotifySetting = 'all' | 'mentions' | 'off';

/**
 * The members a message's mentions tell. A notice goes to a person who is named, is not the author, has not turned
 * the room Off and has not blocked the author. `settings` holds the notification setting of every current member
 * who may be told, so a person absent from it is not a member and gets nothing. A person who blocked the author
 * is left out without a trace: the author must never learn of a block. Each person is told once, in the order they
 * were named. A resident's message has no author account.
 */
export function mentionRecipients(input: {
  readonly authorAccountId?: string;
  readonly mentioned: readonly string[];
  readonly settings: ReadonlyMap<string, NotifySetting>;
  readonly blockedAuthor: ReadonlySet<string>;
}): string[] {
  const told = new Set<string>();
  for (const accountId of input.mentioned) {
    const setting = input.settings.get(accountId);
    if (setting === undefined || setting === 'off') continue;
    if (accountId === input.authorAccountId || input.blockedAuthor.has(accountId)) continue;
    told.add(accountId);
  }
  return [...told];
}
