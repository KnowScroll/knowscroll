import type { ThreadCall, ThreadEpisode } from '@knowscroll/contracts';
import { PlusMenu, type PlusMenuRow, type Spot } from '@knowscroll/ui';
import { momentWords } from './part-sheet';

export interface ThreadPlusProps {
  readonly visible: boolean;
  /** Where the + stands, so the menu grows out of it. */
  readonly from: Spot | undefined;
  readonly calls: readonly ThreadCall[];
  /** The part that is the person's now. Nothing when it is gone. */
  readonly part: ThreadEpisode | undefined;
  /** The Reel that is open in the thread's player. */
  readonly playing: ThreadEpisode | undefined;
  readonly onClose: () => void;
  readonly onCall: (part: number) => void;
  readonly onMoment: (episode: ThreadEpisode) => void;
}

/**
 * What the + of a thread offers (D-509): the call before a part while the person can still make it, and a moment. Other
 * Reels and Scrolls are not shared here: a thread is about its own parts (the owner's choice).
 */
export function ThreadPlus({ visible, from, calls, part, playing, onClose, onCall, onMoment }: ThreadPlusProps) {
  const call = calls.find(({ stage }) => stage === 'open');
  const about = playing ?? part;
  const rows: PlusMenuRow[] = [];
  if (call !== undefined)
    rows.push({
      icon: 'callIt',
      label: `Call it before Part ${String(call.part)}`,
      detail: 'Guess what happens, then read to find out',
      onPress: () => onCall(call.part),
      testID: 'plus-call',
    });
  if (about !== undefined)
    rows.push({
      icon: 'shareMoment',
      label: 'Share a moment',
      detail: playing === undefined ? momentWords(about) : 'Post the bit you’re watching',
      onPress: () => onMoment(about),
      testID: 'plus-moment',
    });
  return (
    <PlusMenu
      visible={visible}
      label="Call it or share a moment"
      from={from}
      onClose={onClose}
      rows={rows}
      testID="thread-plus-menu"
    />
  );
}
