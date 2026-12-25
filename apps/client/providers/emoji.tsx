import { useMemo, type ReactNode } from 'react';
import { emojiPieces, onlyEmoji, spokenEmoji } from '@knowscroll/client-core';
import { EmojiContext, type EmojiLook, type EmojiSetting } from '@knowscroll/ui';
import { useDevicePreferences } from './device-preferences';

/** Where Google's moving emoji are. A server keeps `/assets/*` for a year, so a changed set gets a folder of its own. */
const GOOGLE = '/assets/emoji/google-1';

/** A text as the shared components draw it: its words, and its emoji with their pictures. */
export const drawnPieces = (text: string): readonly (string | EmojiLook)[] =>
  emojiPieces(text).map((piece) => {
    if (piece.kind === 'words') return piece.text;
    if (piece.kind === 'party') return { text: `:${piece.code}:`, party: { code: piece.code, name: piece.name } };
    return { text: piece.text, moving: piece.moving === undefined ? undefined : `${GOOGLE}/${piece.moving}.bin` };
  });

/** The emoji of a message that has nothing else in it: those are drawn big, without a bubble. */
export const bigEmoji = (text: string): readonly EmojiLook[] | undefined =>
  onlyEmoji(text) === undefined
    ? undefined
    : drawnPieces(text).filter((piece): piece is EmojiLook => typeof piece !== 'string');

/** Emoji in every text below, moving or still as the person chose on this device (D-515). */
export function AppEmoji({ children }: { readonly children: ReactNode }) {
  const { movingEmoji } = useDevicePreferences().preferences;
  const setting = useMemo<EmojiSetting>(
    () => ({ cut: drawnPieces, say: spokenEmoji, moving: movingEmoji }),
    [movingEmoji],
  );
  return <EmojiContext value={setting}>{children}</EmojiContext>;
}
