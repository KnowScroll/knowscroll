import { createContext, useContext } from 'react';

/** The room that the address of a room's layout names. */
export const RoomOfAddress = createContext<string | undefined>(undefined);

/**
 * The same ID for the layout's first screen. That screen can start without one of its own: when rooms were away for a while (feature
 * control, D-522), the navigator inside the layout starts anew and knows only which screen is its first.
 */
export function useRoomOfAddress(): string {
  const roomId = useContext(RoomOfAddress);
  if (roomId === undefined) throw new Error('useRoomOfAddress outside a room');
  return roomId;
}
