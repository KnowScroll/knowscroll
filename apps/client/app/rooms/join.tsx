import { RoomLinkScreen } from '../../features/rooms/room-link-screen';

/** `/rooms/join#invite=<secret>`: the page a private room's link opens. A fixed name, so it never reads as a room's ID. */
export default function RoomJoin() {
  return <RoomLinkScreen />;
}
