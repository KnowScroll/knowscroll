import { useRouter } from 'expo-router';
import type { RoomChannelRow } from '@knowscroll/contracts';
import { closeThen } from '../../platform/close-then';
import { channelHref, isCurrentRow, roomHref, threadsHref, type CurrentChannel } from './room-links';

/**
 * How the channel list moves around a room. A channel (General, the Feed, a pinned topic) takes the place of the one you are in, so Back
 * from any of them is Back to Talk; a thread opens over the channel, so Back is the channel. Choosing the channel you are in only
 * closes the list. `close` is the list's own sheet, if it is in one: it closes first and the screen changes after its own Back (D-238).
 */
export function useRoomNavigation(roomId: string, current: CurrentChannel) {
  const router = useRouter();
  const go = (run: () => void, close: (() => void) | undefined) => {
    if (close === undefined) run();
    else closeThen(close, run);
  };
  return {
    openRow(row: RoomChannelRow, close?: () => void) {
      if (isCurrentRow(row, current)) {
        close?.();
        return;
      }
      const href = channelHref(roomId, row);
      const channel = row.kind === 'general' || row.kind === 'feed' || row.kind === 'pinned';
      go(() => (channel ? router.replace(href) : router.push(href)), close);
    },
    openGeneral(close?: () => void) {
      if (current.kind === 'general') close?.();
      else go(() => router.replace(roomHref(roomId)), close);
    },
    openAllThreads(close?: () => void) {
      go(() => router.push(threadsHref(roomId)), close);
    },
  };
}
