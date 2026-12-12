import type { RoomSummary } from '@knowscroll/contracts';

/**
 * Whether the person may pin or unpin a discussion: the maker of a private room, and never General, which is where everyone lands.
 * An engine room is looked after by the operator, so no member pins there. The server decides again when the command comes in.
 */
export function mayPinHere(input: {
  readonly discussionKind: string;
  readonly roomKind: RoomSummary['kind'];
  readonly isMaker: boolean;
}): boolean {
  return input.discussionKind !== 'general' && input.roomKind === 'private' && input.isMaker;
}
