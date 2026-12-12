import { useLocalSearchParams } from 'expo-router';
import { RoomDiscussionScreen } from '../../../../features/rooms/room-discussion-screen';

/**
 * `/rooms/<id>/t/<discussionId>`: one discussion of a room (R02): a thread as a page of its own, or, for a topic a moderator pinned,
 * a channel under the room's header.
 */
export default function RoomDiscussion() {
  const { roomId, discussionId } = useLocalSearchParams<{ roomId: string; discussionId: string }>();
  return <RoomDiscussionScreen roomId={roomId} discussionId={discussionId} />;
}
