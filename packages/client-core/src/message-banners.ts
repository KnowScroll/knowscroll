import type {
  ContentThreadRef,
  DirectConversationRef,
  DirectConversationSummary,
  PublicPersonRef,
  ThreadSummary,
} from '@knowscroll/contracts';
import { cutShort, spokenEmoji } from './emoji/emoji-pieces';
import { describeMessage, inboxRowView } from './talk-format';
import { threadMessageWords, threadRowView } from './thread-inbox';

/** A message that came while the person was elsewhere in the app (D-508). */
export interface MessageBanner {
  readonly chatId: string;
  /** The chat a tap opens. */
  readonly opens:
    | { readonly kind: 'direct'; readonly ref: DirectConversationRef }
    | { readonly kind: 'thread'; readonly ref: ContentThreadRef };
  /** The thread it is in, by name. A direct chat has no other name than the friend's. */
  readonly thread: string | undefined;
  readonly from: PublicPersonRef;
  readonly words: string;
  /** Its place in the chat: a newer message of the same chat has a higher one. */
  readonly sequence: number;
  /** How many messages of this chat have come since the person last saw it or put its banner away. */
  readonly count: number;
}

/** A banner says "now": what was said longer ago than this is no news, as after a sleep or a lost connection. */
export const NOW_MS = 2 * 60_000;

/** Where the person is, as far as a banner needs to know. */
export interface BannerPlace {
  /** The chat, thread or room that is on the screen. Its own words are never a banner. */
  readonly open: string | undefined;
  /** Talk's own list is the page: the row goes up by itself, with its dot. */
  readonly list: boolean;
  /** A Scroll is being read. */
  readonly reading: boolean;
}

export interface MessageBanners {
  /**
   * Takes what the app has read of Talk (`undefined`: not read yet; `'gone'`: the person does not have that part of Talk) and
   * gives the messages that wait for their banner, the first to come first. The first read of each list, also of one that comes
   * back, only says what was already there.
   */
  readonly observe: (heard: {
    readonly chats: readonly DirectConversationSummary[] | 'gone' | undefined;
    readonly threads: readonly ThreadSummary[] | 'gone' | undefined;
    readonly place: BannerPlace;
    /** The person's "Chat banners" on this device. */
    readonly on: boolean;
  }) => readonly MessageBanner[];
  /** It was opened, put away, or has had its time. The next message of that chat is a new banner. */
  readonly done: (chatId: string) => void;
}

/** One chat or thread as the list has it now. */
interface Chat {
  readonly chatId: string;
  readonly sequence: number;
  readonly readThrough: number;
  /** When its last message was said, by the server's clock. */
  readonly at: number;
  /** What a banner would say; none for what never makes one. */
  readonly says: Omit<MessageBanner, 'chatId' | 'sequence' | 'count'> | undefined;
}

function direct(item: DirectConversationSummary): Chat {
  const last = item.lastMessage;
  const tells = last?.status === 'available' && inboxRowView(item).unread && !item.own.muted && item.ended !== true;
  return {
    chatId: item.conversation.conversationId,
    sequence: item.latestMessageSequence,
    readThrough: item.own.readThroughSequence,
    at: last?.status === 'available' ? Date.parse(last.recordedAt) : 0,
    says: tells
      ? {
          opens: { kind: 'direct', ref: item.conversation },
          thread: undefined,
          from: last.author,
          words: describeMessage(last, item.peer.personId),
        }
      : undefined,
  };
}

function thread(item: ThreadSummary): Chat {
  const last = item.lastMessage;
  const row = threadRowView(item);
  const tells = last?.status === 'available' && row.unread && !item.own.muted;
  return {
    chatId: item.thread.threadId,
    sequence: item.latestMessageSequence,
    readThrough: item.own.readThroughSequence,
    at: last?.status === 'available' ? Date.parse(last.recordedAt) : 0,
    says: tells
      ? {
          opens: { kind: 'thread', ref: item.thread },
          thread: row.title,
          from: last.author,
          words: threadMessageWords(last),
        }
      : undefined,
  };
}

type Ear = (chats: readonly Chat[]) => readonly { readonly chat: Chat; readonly after: number }[];

/**
 * What came since the last read of one list. A chat the list had before is told by its last message. One it did not have
 * (`unannounced`) is new if a friend can begin it and its message is later than all that was heard: an older page of the
 * list brings old messages.
 */
function createEar(unannounced: boolean): Ear {
  const heard = new Map<string, number>();
  let latest: number | undefined;
  return (chats) => {
    const before = latest;
    const came =
      before === undefined
        ? []
        : chats.flatMap((chat) => {
            const known = heard.get(chat.chatId);
            if (known === undefined ? !unannounced || chat.at <= before : chat.sequence <= known) return [];
            return [{ chat, after: Math.max(known ?? 0, chat.readThrough) }];
          });
    for (const chat of chats) {
      heard.set(chat.chatId, Math.max(heard.get(chat.chatId) ?? 0, chat.sequence));
      latest = Math.max(latest ?? 0, chat.at);
    }
    latest ??= 0;
    return came;
  };
}

export function createMessageBanners(time: () => number = Date.now): MessageBanners {
  // A thread is in the list from when the person joined or started it, so its first sight is never news.
  const ears = { chats: createEar(true), threads: createEar(false) };
  /** By chat, in the order they came, with the last message before them. */
  const waiting = new Map<string, number>();
  let chats: readonly Chat[] = [];
  let threads: readonly Chat[] = [];
  return {
    observe({ chats: directs, threads: groups, place, on }) {
      const came: ReturnType<Ear>[number][] = [];
      if (directs === 'gone') {
        chats = [];
        ears.chats = createEar(true);
      } else if (directs !== undefined) {
        chats = directs.map(direct);
        came.push(...ears.chats(chats));
      }
      if (groups === 'gone') {
        threads = [];
        ears.threads = createEar(false);
      } else if (groups !== undefined) {
        // An invitation is a card in Talk and not a message. The thread is new to the list once the person has joined.
        threads = groups.filter((item) => item.state === 'joined').map(thread);
        came.push(...ears.threads(threads));
      }
      for (const { chat, after } of came.sort((a, b) => a.chat.at - b.chat.at))
        if (!waiting.has(chat.chatId)) waiting.set(chat.chatId, after);
      const now = new Map([...chats, ...threads].map((chat) => [chat.chatId, chat]));
      return [...waiting].flatMap(([chatId, after]) => {
        const chat = now.get(chatId);
        const told = !on || place.list || chatId === place.open || chat?.says === undefined;
        if (told || time() - chat.at > NOW_MS) {
          waiting.delete(chatId);
          return [];
        }
        return [{ ...chat.says, chatId, sequence: chat.sequence, count: Math.max(1, chat.sequence - after) }];
      });
    },
    done: (chatId) => void waiting.delete(chatId),
  };
}

/** What a banner says and what its button is called. */
export interface BannerWords {
  /** The small line above: where, and that it is now. */
  readonly label: string;
  readonly lead: string;
  readonly words: string | undefined;
  /** All of it for a screen reader, and what a tap does. */
  readonly action: string;
}

/** More than this is not read in a few seconds, by eye or by ear. */
const WORDS_MAX = 160;
const ended = (words: string): string => (/[.!?…]$/u.test(words) ? words : `${words}.`);

export function messageBannerWords(banner: MessageBanner): BannerWords {
  const name = banner.from.displayName;
  const words = cutShort(banner.words.replace(/\s+/gu, ' ').trim(), WORDS_MAX);
  const said = ended(spokenEmoji(words));
  return banner.thread === undefined
    ? {
        label: 'Talk · now',
        lead: name,
        words,
        action: `${name}: ${said} Open the chat`,
      }
    : {
        label: `${banner.thread} · now`,
        lead: name,
        words,
        action: `${name} in ${banner.thread}: ${said} Open the thread`,
      };
}
