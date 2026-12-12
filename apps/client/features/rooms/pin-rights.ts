import type { RoomRole, RoomSummary } from '@knowscroll/contracts';

/**
 * Whether the person may pin or unpin a discussion: whoever looks after the room, which its kind decides (the maker of a private room,
 * a moderator of a library room), and never General, which is where everyone lands. The server decides again when the command comes in.
 */
export function mayPinHere(input: {
  readonly discussionKind: string;
  readonly roomKind: RoomSummary['kind'];
  readonly role: RoomRole;
  readonly isMaker: boolean;
}): boolean {
  if (input.discussionKind === 'general') return false;
  return input.roomKind === 'private' ? input.isMaker : input.role === 'moderator';
}
