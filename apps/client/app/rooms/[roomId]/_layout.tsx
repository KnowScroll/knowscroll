import { Stack, useLocalSearchParams } from 'expo-router';
import { useDisplay } from '@knowscroll/ui';
import { RoomOfAddress } from '../../../features/rooms/room-of-address';
import { RoomWorkspace } from '../../../features/rooms/room-workspace';
import { screenLoadLayout } from '../../../platform/screen-load-boundary';

/**
 * A room's screens: the layout holds the room (its controller, its channel list and its people) for every screen below it. On a phone or
 * tablet each screen is a page of its own; from 1024 px (D04, V6_D01) a member sees the room's list, the open channel and the people
 * side by side, and the screens below render in the centre.
 */
export default function RoomLayout() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { breakpoint } = useDisplay();
  return (
    <RoomOfAddress.Provider value={roomId}>
      <RoomWorkspace roomId={roomId} desktop={breakpoint === 'desktop'}>
        <Stack screenOptions={{ headerShown: false }} screenLayout={screenLoadLayout} />
      </RoomWorkspace>
    </RoomOfAddress.Provider>
  );
}
