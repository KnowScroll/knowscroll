import { dayLabel, joinNames, threadRowView } from '@knowscroll/client-core';
import type { ContentThreadRef, ConversationMessage, PublicPersonRef, ThreadSummary } from '@knowscroll/contracts';
import { rootOfCard } from './start-thread-sheet';

/** A Reel or Scroll that was sent in this chat. */
export interface SharedCard {
  readonly kind: 'reel' | 'scroll';
  readonly title: string;
  readonly at: Date;
  readonly assetId: string;
  /** The friend who sent it; undefined for the reader. */
  readonly by: string | undefined;
}
/** A thread both people are in. */
export interface SharedThread {
  readonly kind: 'thread';
  readonly title: string;
  readonly at: Date;
  /** What the thread is about: its world is drawn from this. */
  readonly assetId: string;
  readonly thread: ContentThreadRef;
  /** Everyone in it but the reader. */
  readonly people: readonly string[];
}
export type SharedHere = SharedCard | SharedThread;

/**
 * What two people share: the Reels and Scrolls sent in this chat and the threads they are both in, newest first. A card
 * that was withdrawn or removed is not listed, and one sent twice is listed where it was sent last. This is what the
 * people put there themselves: nothing about what either of them opened or read.
 */
export function sharedHere(
  messages: readonly ConversationMessage[],
  peer: PublicPersonRef,
  threads: readonly ThreadSummary[],
): SharedHere[] {
  const cards = new Map<string, SharedCard>();
  for (const message of messages) {
    if (message.status !== 'available' || message.body.kind !== 'content') continue;
    const root = rootOfCard(message.body.content);
    if (root === undefined) continue;
    cards.set(root.target.assetId, {
      kind: root.metadata.kind,
      title: root.metadata.title,
      at: new Date(message.recordedAt),
      assetId: root.target.assetId,
      by: message.author.personId === peer.personId ? peer.displayName : undefined,
    });
  }
  const both = threads
    .filter((item) => item.state === 'joined' && item.people.some(({ personId }) => personId === peer.personId))
    .map((item): SharedThread => {
      const { title, at } = threadRowView(item);
      const people = item.people.map(({ displayName }) => displayName);
      return { kind: 'thread', title, at, assetId: item.root.target.assetId, thread: item.thread, people };
    });
  return [...cards.values(), ...both].sort((first, second) => second.at.getTime() - first.at.getTime());
}

/** The line under its title: "Scroll · from Ravi Menon · today", "Thread · you, Ravi Menon and Meera Iyer". */
export function sharedLine(entry: SharedHere, now: Date): string {
  if (entry.kind === 'thread') return `Thread · ${joinNames(['you', ...entry.people])}`;
  const day = dayLabel(entry.at, now);
  const when = day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day;
  return `${entry.kind === 'reel' ? 'Reel' : 'Scroll'} · from ${entry.by ?? 'you'} · ${when}`;
}
