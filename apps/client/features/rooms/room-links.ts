const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A room's address. The same room ID everywhere; only where the station sits on a map is personal. */
export const roomHref = (roomId: string): string => `/rooms/${roomId}`;

/** One discussion of a room (R02). */
export const discussionHref = (roomId: string, discussionId: string): string => `/rooms/${roomId}/t/${discussionId}`;

/** Whether a route parameter is a well-formed ID, so a malformed address is never sent to the API. */
export const isRoomId = (value: string | undefined): value is string => value !== undefined && UUID.test(value);

/** A room's Feed: the channel of what its residents found and its members posted. */
export const feedHref = (roomId: string): string => `/rooms/${roomId}/feed`;

/** All of a room's threads, with the Hot, New and Unanswered sorts. */
export const threadsHref = (roomId: string): string => `/rooms/${roomId}/threads`;

/** Which channel the person is in, so its row in the list is marked: General, the Feed, or any other discussion by ID. */
export type CurrentChannel =
  | { readonly kind: 'general' }
  | { readonly kind: 'feed' }
  | { readonly kind: 'discussion'; readonly discussionId: string };

/** Where a row of the channel list goes. */
export const channelHref = (roomId: string, row: { readonly kind: string; readonly discussionId: string }): string =>
  row.kind === 'general'
    ? roomHref(roomId)
    : row.kind === 'feed'
      ? feedHref(roomId)
      : discussionHref(roomId, row.discussionId);

/** Whether a row is the channel the person is in. */
export const isCurrentRow = (
  row: { readonly kind: string; readonly discussionId: string },
  current: CurrentChannel,
): boolean =>
  current.kind === 'feed'
    ? row.kind === 'feed'
    : current.kind === 'general'
      ? row.kind === 'general'
      : row.discussionId === current.discussionId;
