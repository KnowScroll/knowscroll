import type { PublicPersonRef } from '@knowscroll/contracts';
import type { RoomLinkRefusal } from '@knowscroll/client-core';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** "Fri 19 Dec": the day a link stops working, in the person's own time. */
export const endsWords = (expiresAt: string): string => DAY.format(new Date(expiresAt)).replace(',', '');

/** "Mira, Ravi and Asha are inside." The faces are at most three, so a bigger room says how many more there are. */
export function insideWords(faces: readonly PublicPersonRef[], memberCount: number): string | undefined {
  const names = faces.map((face) => face.displayName);
  if (names.length === 0) return undefined;
  const more = memberCount - names.length;
  if (more > 0) return `${names.join(', ')} and ${String(more)} more ${more === 1 ? 'is' : 'are'} inside.`;
  if (names.length === 1) return `${names[0]!} is inside.`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!} are inside.`;
}

/** What a real link says when it did not let its holder in. `unavailable` gives no reason, on purpose. */
export const REFUSAL_WORDS: Record<RoomLinkRefusal, { readonly title: string; readonly body: string }> = {
  expired: { title: 'This link has expired', body: 'Ask the person who sent it for a new link.' },
  turned_off: { title: 'This link was turned off', body: 'Ask the person who sent it for a new link.' },
  full: { title: 'This room is full', body: 'It has as many people as it can hold.' },
  unavailable: { title: 'This link doesn’t work', body: 'Ask the person who sent it for a new one.' },
};
