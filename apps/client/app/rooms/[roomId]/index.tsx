import { useRoomOfAddress } from '../../../features/rooms/room-of-address';
import { RoomScreen } from '../../../features/rooms/room-screen';

/** `/rooms/<id>`: a room, as a preview before joining (R01) and, for a member, its # general channel (Rooms v6). */
export default function Room() {
  return <RoomScreen roomId={useRoomOfAddress()} />;
}
