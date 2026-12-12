import type { AccountScope } from './account-scope';
import { talkFailure } from './talk-failure';

const VERSION = 'rooms.v1' as const;

/** What making a link answered. The secret is in the `made` answer only; nothing here keeps it. */
export type MadeRoomLink =
  | { readonly status: 'made'; readonly token: string; readonly expiresAt: string }
  /** The room does not let this person make a link (not a member, invites off, the room is gone). */
  | { readonly status: 'unavailable' }
  /** No answer: a link may have been made that nobody saw. Making another replaces it. */
  | { readonly status: 'offline' }
  | { readonly status: 'failed' };

/**
 * Makes the person's invite link for a room. Every try is a command of its own: the room shows the secret only to the command that
 * makes the link, never to a repeat of it, so a retry of an unknown outcome could not be given the secret. The person's own earlier
 * link is replaced; other members' links are not.
 */
export async function makeRoomLink(scope: AccountScope, newId: () => string, roomId: string): Promise<MadeRoomLink> {
  try {
    const made = await scope.api.rooms.createLink({ version: VERSION, commandId: newId(), roomId });
    if (made.delivery.status !== 'available') return { status: 'failed' };
    return { status: 'made', token: made.delivery.token, expiresAt: made.acceptance.expiresAt };
  } catch (error) {
    const kind = talkFailure(error);
    return { status: kind === 'unavailable' ? 'unavailable' : kind === 'offline' ? 'offline' : 'failed' };
  }
}
