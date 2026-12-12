/**
 * The Talk tab's unread dot reads the inbox on every signed-in screen, so a fixture that answers
 * `/v1/**` strictly must answer these reads too: direct conversations, content threads and rooms. The
 * Universe also asks for the room stations beside its systems, and once an account has opened it, whether the opening has
 * been seen (D-114): these fixtures have seen it. They have none of the rest. Talk also reads the person's matching opt-in and
 * waiting invitations (Rooms v6, #965): these fixtures have already turned matching on, so Talk offers nothing, and have no
 * invitation. rooms-matching-fixture.ts answers both itself.
 */
const DIRECT_INBOX_PATH = '/v1/social/conversations/inbox';
const THREAD_INBOX_PATH = '/v1/social/threads/inbox';
const ROOM_LIST_PATH = '/v1/rooms/list';
const ROOM_STATIONS_PATH = '/v1/rooms/stations';
const FIRST_OPEN_PATH = '/v1/account/universe/first-open';
/** The in-app banner reads the person's notices on every signed-in screen, and marking one read is its own call. */
const NOTICES_READ_PATH = '/v1/notices/read';
const NOTICES_MARK_READ_PATH = '/v1/notices/mark-read';
const MATCHING_OPT_IN_PATH = '/v1/matchmaker/opt-in/read';
const MATCH_INVITES_PATH = '/v1/matchmaker/invites/read';

export const isInboxPath = (path: string): boolean =>
  path === DIRECT_INBOX_PATH ||
  path === THREAD_INBOX_PATH ||
  path === ROOM_LIST_PATH ||
  path === ROOM_STATIONS_PATH ||
  path === NOTICES_READ_PATH ||
  path === NOTICES_MARK_READ_PATH ||
  path === MATCHING_OPT_IN_PATH ||
  path === MATCH_INVITES_PATH ||
  path === FIRST_OPEN_PATH;

export function emptyInbox(path: string, body: Record<string, unknown>, accountId: string): Record<string, unknown> {
  if (path === FIRST_OPEN_PATH) return { claimed: false };
  if (path === MATCHING_OPT_IN_PATH)
    return {
      version: 'matchmaker.v1',
      scope: { accountId, privacyEpoch: 1 },
      enabled: true,
      notifyOnMatch: true,
      profileClaimed: true,
    };
  if (path === MATCH_INVITES_PATH)
    return { version: 'matchmaker.v1', scope: { accountId, privacyEpoch: 1 }, invites: [] };
  if (path === NOTICES_READ_PATH)
    return { version: 'notices.v1', readId: body['readId'], scope: { accountId, privacyEpoch: 1 }, items: [] };
  if (path === NOTICES_MARK_READ_PATH)
    return { version: 'notices.v1', scope: { accountId, privacyEpoch: 1 }, marked: 0 };
  if (path === ROOM_LIST_PATH || path === ROOM_STATIONS_PATH)
    return {
      version: 'rooms.v1',
      readId: body['readId'],
      scope: { accountId, privacyEpoch: 1 },
      status: 'ready',
      ...(path === ROOM_LIST_PATH ? { items: [] } : { stations: [] }),
    };
  return {
    version: path === THREAD_INBOX_PATH ? 'content-thread.v1' : 'direct-conversation.v1',
    readId: body['readId'],
    scope: { accountId, privacyEpoch: 1 },
    status: 'ready',
    limit: body['limit'],
    viewRevision: 1,
    items: [],
    // A thread inbox is one page of at most 50, so it has no continuation.
    ...(path === THREAD_INBOX_PATH ? {} : { continuation: { kind: 'end' } }),
  };
}
