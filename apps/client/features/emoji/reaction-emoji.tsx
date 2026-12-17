import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_REACTION_KINDS, type MessageReactionKind } from '@knowscroll/contracts';
import { useDisplay, type HeldEmoji } from '@knowscroll/ui';
import { useDevicePreferences } from '../../providers/device-preferences';
import { withLastEmoji } from '../account/device-preferences';
import { EmojiPicker, PICKER_WIDTH, pickerHeight } from './emoji-picker';
import { useEmojiList } from './use-emoji-list';

/** From the edge of a phone to the emoji at its foot, as `HoldLayer` draws them. */
const EDGE = 12;
/** What stays free over them on a phone: a line or two of the message. */
const MESSAGE = 80;

/** How all emoji stand under a held message: across the foot of a phone, elsewhere a card. */
export function useHeldEmoji(): Omit<HeldEmoji, 'picker'> {
  const window = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const { breakpoint } = useDisplay();
  if (Platform.OS === 'web' && breakpoint !== 'compact' && breakpoint !== 'phone')
    return { sheet: false, width: PICKER_WIDTH, height: pickerHeight(window) };
  const wanted = Math.max(260, Math.min(400, Math.round(window.height * 0.55)));
  const room = window.height - safe.top - safe.bottom - EDGE - MESSAGE;
  return { sheet: true, width: window.width - 2 * EDGE, height: Math.min(wanted, room) };
}

/** All emoji, to react with one of them (D-516). Only a message that has twenty different ones takes no other. */
export function ReactionEmoji({
  place,
  full,
  onPick,
  onClose,
}: {
  readonly place: Omit<HeldEmoji, 'picker'>;
  /** Another one was just refused, because the message has twenty different ones. */
  readonly full: boolean;
  /** Whether it was taken. */
  readonly onPick: (kind: MessageReactionKind) => boolean;
  readonly onClose: () => void;
}) {
  const list = useEmojiList('reaction');
  const { preferences, update } = useDevicePreferences();
  return (
    <EmojiPicker
      list={list}
      sheet={place.sheet}
      height={place.height}
      last={preferences.lastEmoji}
      tone={preferences.emojiTone}
      onTone={(emojiTone) => update({ emojiTone })}
      hint="Pick one"
      note={
        full
          ? `This message has ${String(MAX_REACTION_KINDS)} different reactions. You can still add to one of them.`
          : undefined
      }
      onPick={(emoji) => {
        const kind = typeof list === 'object' ? list.inTone(emoji, preferences.emojiTone) : emoji.text;
        if (onPick(kind)) update({ lastEmoji: withLastEmoji(preferences.lastEmoji, emoji.text) });
      }}
      onClose={onClose}
    />
  );
}
