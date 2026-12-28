import { clamp, ease } from './numbers';

/** What the position does to the words: what comes, what goes, and how far. */

/** The title goes away as the first paragraph comes. */
export const coverOpacity = (position: number): number => 1 - ease(0.12, 0.6, position);

export const minutesOpacity = (position: number): number => 1 - ease(0, 0.22, position);

export interface QuoteLook {
  readonly opacity: number;
  /** How far under its place it still is. */
  readonly drop: number;
  /** How many of its words are lit. */
  readonly lit: number;
  readonly byOpacity: number;
}

/** A quotation comes up into its place, its words light up one after another, then its author is named, and it goes. */
export function quoteLook(position: number, index: number, words: number): QuoteLook {
  const away = position - index;
  const come = ease(0.44, 0.66, away);
  const go = ease(1.26, 1.44, away);
  return {
    opacity: come * (1 - go),
    drop: (1 - come) * 46 - go * 60,
    lit: Math.round(clamp((away - 0.56) / 0.41) * words),
    byOpacity: ease(0.9, 1, away),
  };
}

/** The opacity of a word that has not been reached. */
export const UNLIT = 0.22;

/** The slider between two shares is there while its paragraph is read. */
export const shareOpacity = (position: number, index: number): number =>
  ease(0.72, 0.9, position - index) * (1 - ease(1.2, 1.32, position - index));

/** How far the picture has moved from one share to the other, when nobody has taken the slider. */
export const shareAt = (position: number, index: number): number => ease(0.94, 1.12, position - index);
