import { useLocalSearchParams } from 'expo-router';
import { AllThreadsScreen } from '../../../features/rooms/all-threads-screen';

/** `/rooms/<id>/threads`: every thread of the room, with its sorts and tags; the channel list's "All N" opens it. */
export default function RoomThreads() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  return <AllThreadsScreen roomId={roomId} />;
}
