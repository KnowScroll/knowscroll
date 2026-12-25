import type { RefObject } from 'react';
import type { HostInstance, TextStyle } from 'react-native';

/** A phone's message box has only letters in it, so a party emoji stands there as its code. */
export const inBox = (message: string): string => message;
export const fromBox = (box: string): string => box;
export const boxFont = (words: string | undefined): string | undefined => words;

export interface BoxEmojiProps {
  readonly box: RefObject<HostInstance | null>;
  /** What stands in the box. */
  readonly text: string;
  /** How the box writes its words and the room it keeps round them. */
  readonly style: TextStyle;
}
export const BoxEmoji = (_props: BoxEmojiProps) => null;
