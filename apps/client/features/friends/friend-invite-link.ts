import { capabilityLinks, discardInitialNativeLink } from '../../platform/capability-link';

/** Friend invitations: a `ksfi_` secret on `/friends/invite`, under the rules every capability link shares. */
const friends = capabilityLinks({ prefix: 'ksfi_', route: 'friends/invite' });

/** Invite capabilities travel only in a fragment, never in a route/query or scoped storage. */
export const friendTokenFromLink = friends.tokenFromLink;

/** Consume the current fragment and erase even invalid input without putting it in router state. */
export const takeBrowserFriendToken = friends.takeBrowserToken;

/** The OS may return the original launch URL forever; it is consumed and dropped once. Initial native links require deliberate paste. */
export const discardInitialNativeFriendLink = discardInitialNativeLink;

/** The caller owns this ephemeral string only until the deliberate clipboard operation finishes. */
export const friendInviteLink = friends.buildLink;
