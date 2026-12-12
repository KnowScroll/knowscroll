import { createContext } from 'react';
import type {
  RoomChannelsController,
  RoomChannelsState,
  RoomController,
  RoomMembersController,
  RoomMembersState,
  RoomState,
} from '@knowscroll/client-core';

/**
 * What a room's layout shares with the screens inside it: the one room controller (so a join or leave changes everything
 * at once instead of after the next poll), the room's channel list and its people (the list's dots and the people panel read the same
 * answers wherever they are drawn, and a channel that is shown moves its own dot), and whether the desktop panes are showing (they do
 * only for a member; an outsider sees the preview alone).
 */
export interface RoomWorkspaceValue {
  readonly controller: RoomController;
  readonly state: RoomState;
  readonly panes: boolean;
  readonly channels: { readonly controller: RoomChannelsController; readonly state: RoomChannelsState };
  readonly members: { readonly controller: RoomMembersController; readonly state: RoomMembersState };
  /**
   * Whether the Watch together sheet (nothing on the stage; choose a Reel) is open. The list's Watch row opens it from wherever the
   * person is, and General shows it, so it is the room's to keep and not one screen's.
   */
  readonly watchSheet: { readonly open: boolean; readonly setOpen: (open: boolean) => void };
}

export const RoomWorkspaceContext = createContext<RoomWorkspaceValue | undefined>(undefined);
