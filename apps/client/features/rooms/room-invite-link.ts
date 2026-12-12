import * as Clipboard from 'expo-clipboard';
import { capabilityLinks } from '../../platform/capability-link';

/** Room links: a `ksri_` secret on `/rooms/join`, under the rules every capability link shares (the secret only in the fragment). */
const rooms = capabilityLinks({ prefix: 'ksri_', route: 'rooms/join' });

/** The secret inside a pasted room link, or `undefined` when it is not exactly a room link. */
export const roomTokenFromLink = rooms.tokenFromLink;

/** Takes the secret from the browser's fragment and removes the fragment, valid or not, so history keeps none. */
export const takeBrowserRoomToken = rooms.takeBrowserToken;

/** The link to give a person. The caller owns it only until the clipboard operation finishes. */
export const roomInviteLink = rooms.buildLink;

/** Puts the room link for a secret on the clipboard. `false` when it could not be copied; the secret is then gone with this call. */
export async function copyRoomInviteLink(token: string): Promise<boolean> {
  const url = roomInviteLink(token);
  if (url === undefined) return false;
  try {
    await Clipboard.setStringAsync(url);
    return true;
  } catch {
    return false;
  }
}
