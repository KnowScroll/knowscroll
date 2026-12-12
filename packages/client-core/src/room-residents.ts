import type { RoomMessage } from '@knowscroll/contracts';

type Available = Extract<RoomMessage, { status: 'available' }>;

/** The quiet line under a scene's last line: residents speak again only after a person has. */
export const RESIDENTS_WAIT_LINE = 'Residents wait for a person now';
/** The line under the header when the room's residents have spent the day's budget. */
export const RESIDENTS_RESTING_LINE = 'Residents are resting today';

const isScene = (message: RoomMessage | undefined): message is Available =>
  message?.status === 'available' && message.author.kind === 'ai' && message.trigger === 'scene';

/**
 * A scene's last line: the one that names a person to ask them in. The server stores that mention itself, so a line that
 * merely talks about someone is never taken for it.
 */
export function asksAPersonIn(message: RoomMessage): boolean {
  return isScene(message) && (message.mentions ?? []).some((mention) => mention.kind === 'person');
}

/**
 * Whether residents are now waiting for a person: the newest message the reader is shown is a scene's last line. It is read from the
 * messages alone, so it goes the moment anyone writes and needs nothing from the server.
 */
export function residentsWaiting(messages: readonly RoomMessage[]): boolean {
  const newest = messages.findLast((message) => message.status !== 'muted');
  return newest !== undefined && asksAPersonIn(newest);
}

/**
 * "Quiet for 6 minutes": what stands above a scene's first line, from the last person's message above it to the line. A
 * scene is only held after a quiet spell, so this says what the quiet was. Nothing for any other message, or when no person
 * wrote in the messages shown.
 */
export function sceneQuietWords(messages: readonly RoomMessage[], index: number): string | undefined {
  const message = messages[index];
  if (!isScene(message) || isScene(messages[index - 1])) return undefined;
  const person = messages
    .slice(0, index)
    .findLast((earlier) => earlier.status === 'available' && earlier.author.kind === 'person');
  if (person?.status !== 'available') return undefined;
  const minutes = Math.floor((Date.parse(message.recordedAt) - Date.parse(person.recordedAt)) / 60_000);
  if (minutes < 1) return undefined;
  if (minutes < 120) return `Quiet for ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return `Quiet for ${String(Math.floor(minutes / 60))} hours`;
}
