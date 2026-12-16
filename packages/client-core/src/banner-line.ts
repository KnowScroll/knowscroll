import type { Notice } from '@knowscroll/contracts';
import type { BannerPlace, BannerWords, MessageBanner } from './message-banners';

/** One banner on the screen: a mention or an invitation, a message, or several chats at once (D-508). */
export type Banner =
  | { readonly kind: 'notice'; readonly key: string; readonly notice: Notice }
  | { readonly kind: 'message'; readonly key: string; readonly message: MessageBanner }
  | { readonly kind: 'many'; readonly key: typeof MANY; readonly messages: readonly MessageBanner[] };

const MANY = 'many';
/** More chats than this do not stand in line: they are one banner. */
export const BANNERS_IN_A_ROW = 3;

/**
 * The banner for the one place there is. The one that shows (`current`, its key) stays until it is over, whatever comes
 * after it; `undefined` then means it is over. With none showing it is the next one: a notice, then the messages in their
 * order. Over a Scroll two chats are already several, and they are one banner.
 */
export function bannerFor(
  current: string | undefined,
  {
    notice,
    messages,
    reading,
  }: {
    readonly notice: Notice | undefined;
    readonly messages: readonly MessageBanner[];
  } & Pick<BannerPlace, 'reading'>,
): Banner | undefined {
  const asNotice = notice === undefined ? undefined : { kind: 'notice' as const, key: notice.noticeId, notice };
  const one = (message: MessageBanner | undefined) =>
    message === undefined ? undefined : { kind: 'message' as const, key: message.chatId, message };
  const many = { kind: 'many' as const, key: MANY, messages } as const;
  if (current === MANY) return messages.length === 0 ? undefined : many;
  if (current !== undefined)
    return asNotice?.key === current ? asNotice : one(messages.find((message) => message.chatId === current));
  if (asNotice !== undefined) return asNotice;
  return messages.length > (reading ? 1 : BANNERS_IN_A_ROW) ? many : one(messages[0]);
}

/** Several chats in one banner: how many messages, and from where. */
export function manyBannerWords(messages: readonly MessageBanner[]): BannerWords {
  const count = messages.reduce((sum, message) => sum + message.count, 0);
  const names = messages.map((message) => message.thread ?? message.from.displayName);
  const rest = names.length - 2;
  const who = rest > 0 ? `${names.slice(0, 2).join(', ')} and ${String(rest)} more` : names.join(' and ');
  const lead = `${String(count)} new ${count === 1 ? 'message' : 'messages'}`;
  return { label: 'Talk · now', lead, words: who, action: `${lead}: ${who}. Open Talk` };
}
