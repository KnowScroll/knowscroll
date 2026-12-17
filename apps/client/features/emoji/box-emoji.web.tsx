import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { loadAsync } from 'expo-font';
import { boxText, messageText } from '@knowscroll/client-core';
import { Emoji } from '@knowscroll/ui';
import emojiSpace from '@knowscroll/design-tokens/fonts/EmojiSpace.ttf';
import { drawnPieces } from '../../providers/emoji';
import type { BoxEmojiProps } from './box-emoji';

const SPACE = 'EmojiSpace';
/** As wide as the blank letter: one and a half times the size of the words. */
const WIDTH = 1.5;

export const inBox = boxText;
export const fromBox = messageText;
/** The words' own font first. Only the blank letters come from ours. */
export const boxFont = (words: string | undefined): string => (words === undefined ? SPACE : `${words}, ${SPACE}`);

/** What somebody copies or cuts out of the box has the codes, not the blank letters, which mean nothing elsewhere. */
function takeCodes(event: ClipboardEvent) {
  const box = event.target as HTMLTextAreaElement;
  const taken = box.value.slice(box.selectionStart, box.selectionEnd);
  const codes = messageText(taken);
  if (codes === taken || event.clipboardData === null) return;
  event.preventDefault();
  event.clipboardData.setData('text/plain', codes);
  if (event.type !== 'cut') return;
  box.setRangeText('', box.selectionStart, box.selectionEnd, 'end');
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * The pictures of the party emoji in the message box (D-515). A text area can hold letters only. So each of them is one blank
 * letter there, and the same text stands over it, unseen and not to be clicked, with a picture at each of those letters.
 */
export function BoxEmoji({ box, text, style }: BoxEmojiProps) {
  const [width, setWidth] = useState<number>();
  const layer = useRef<HTMLElement>(null);
  useEffect(() => {
    void loadAsync({ [SPACE]: emojiSpace }).catch(() => undefined);
  }, []);
  useEffect(() => {
    const area = box.current as unknown as HTMLTextAreaElement | null;
    if (area === null) return undefined;
    const follow = () => {
      if (layer.current !== null) layer.current.style.transform = `translateY(${String(-area.scrollTop)}px)`;
    };
    area.addEventListener('copy', takeCodes);
    area.addEventListener('cut', takeCodes);
    area.addEventListener('scroll', follow);
    return () => {
      area.removeEventListener('copy', takeCodes);
      area.removeEventListener('cut', takeCodes);
      area.removeEventListener('scroll', follow);
    };
  }, [box]);
  const pieces = drawnPieces(messageText(text));
  const some = pieces.some((piece) => typeof piece === 'object' && piece.party !== undefined);
  // A bar beside the words makes the lines shorter, where a browser draws one.
  useLayoutEffect(() => {
    const area = box.current as unknown as HTMLTextAreaElement | null;
    if (!some || area === null) return;
    setWidth(area.clientWidth);
    if (layer.current !== null) layer.current.style.transform = `translateY(${String(-area.scrollTop)}px)`;
  }, [box, some, text]);
  if (!some) return null;
  const size = (style.fontSize ?? 0) * WIDTH;
  const lift = { top: ((style.lineHeight ?? size) - size) / 2, width: size, height: size };
  return (
    <View aria-hidden pointerEvents="none" style={styles.window} testID="box-emoji">
      <Text
        ref={layer as never}
        allowFontScaling={false}
        style={[style, styles.words, width === undefined ? null : { width }]}
      >
        {pieces.map((piece, n) =>
          typeof piece === 'string' ? (
            piece
          ) : piece.party === undefined ? (
            piece.text
          ) : (
            <Text key={n} style={styles.letter}>
              {boxText(piece.text)}
              <View style={[styles.picture, lift]}>
                <Emoji look={piece} size={size} />
              </View>
            </Text>
          ),
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', top: 2, left: 2, right: 2, bottom: 2, overflow: 'hidden', borderRadius: 22 },
  words: { color: 'transparent' },
  letter: { position: 'relative' },
  picture: { position: 'absolute', left: 0 },
});
