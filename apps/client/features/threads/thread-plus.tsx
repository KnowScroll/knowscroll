import type { ThreadEpisode } from '@knowscroll/contracts';
import { PlusMenu, type PlusMenuRow, type Spot } from '@knowscroll/ui';
import { momentWords } from './part-sheet';

export interface ThreadPlusProps {
  readonly visible: boolean;
  /** Where the + stands, so the menu grows out of it. */
  readonly from: Spot | undefined;
  /** The part that is the person's now. Nothing when it is gone. */
  readonly part: ThreadEpisode | undefined;
  /** The Reel that is open in the thread's player. */
  readonly playing: ThreadEpisode | undefined;
  readonly onClose: () => void;
  readonly onMoment: (episode: ThreadEpisode) => void;
}

/**
 * What the + of a thread offers (D-509): a moment. Other
 * Reels and Scrolls are not shared here: a thread is about its own parts (the owner's choice).
 */
export function ThreadPlus({ visible, from, part, playing, onClose, onMoment }: ThreadPlusProps) {
  const about = playing ?? part;
  const rows: PlusMenuRow[] = [];
  if (about !== undefined)
    rows.push({
      icon: 'shareMoment',
      label: 'Share a moment',
      detail: momentWords(about, playing !== undefined),
      onPress: () => onMoment(about),
      testID: 'plus-moment',
    });
  return (
    <PlusMenu
      visible={visible}
      label="Share a moment"
      from={from}
      onClose={onClose}
      rows={rows}
      testID="thread-plus-menu"
    />
  );
}
