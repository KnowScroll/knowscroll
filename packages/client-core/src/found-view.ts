import type { TalkSearchHit, ThreadSummary } from '@knowscroll/contracts';
import { joinNames } from './party-lines';
import { threadTitleOf } from './thread-inbox';
import { spokenEmoji, tidyCut } from './emoji/emoji-pieces';

/** What stands beside the words of a message that a search found. */
export interface FoundView {
  /** The chat or thread it is in. */
  readonly chatId: string;
  /** "You" or the writer's name. */
  readonly who: string;
  /** "with Ravi Menon", "in Moon & tides". Nothing where `who` says it already, or where only one chat is searched. */
  readonly where: string | undefined;
  /** Never a time: "Today", "Yesterday", "Sat", "14 Nov", and the year when it is another one. */
  readonly day: string;
  /** All of it in one line, with the words, for a screen reader. */
  readonly label: string;
}

/** Who is in a thread, as a line under its name: "you, Ravi Menon and Meera Iyer". */
export function peopleOfThread({ people, ownPersonId }: Pick<ThreadSummary, 'people' | 'ownPersonId'>): string {
  const others = people.filter(({ personId }) => personId !== ownPersonId).map(({ displayName }) => displayName);
  return others.length === 0 ? 'only you' : joinNames(['you', ...others]);
}

function foundDay(at: Date, now: Date, locale?: string): string {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return at.toLocaleDateString(locale, { weekday: 'short' });
  const month = at.toLocaleDateString(locale, { month: 'short' });
  const date = `${String(at.getDate())} ${month}`;
  return at.getFullYear() === now.getFullYear() ? date : `${date} ${String(at.getFullYear())}`;
}

export function foundView(hit: TalkSearchHit, now: Date, oneChat = false): FoundView {
  const { place, author, mine } = hit;
  const where = oneChat
    ? undefined
    : place.kind === 'thread'
      ? `in ${threadTitleOf(place)}`
      : mine
        ? `with ${place.peer.displayName}`
        : undefined;
  const who = mine ? 'You' : author.displayName;
  const day = foundDay(new Date(hit.recordedAt), now);
  return {
    chatId: place.kind === 'thread' ? place.thread.threadId : place.conversation.conversationId,
    who,
    where,
    day,
    label: `${[where === undefined ? who : `${who} ${where}`, day].join(', ')}: ${spokenEmoji(tidyCut(hit.excerpt))}`,
  };
}
