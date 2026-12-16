import { useEffect } from 'react';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTalkMotion } from '@knowscroll/ui';

/** The bar of a thread's player, which is all of it once it is folded. With bigger letters it is higher. */
export const BAR = 58;
/** Where the picture stands in the bar then: as big and as round as a part's world, which is under it. */
export const SLOT = { left: 11, size: 34 } as const;
const EDGE = 1;
/** The picture when it is open: a Reel is upright, and the conversation stays in view under it. */
const PICTURE = { least: 120, most: 220, share: 0.26, ratio: 9 / 16, corner: 14 };
const UNDER = 14;
/** The room under the words at the foot: the one line under the picture, or why there is no picture. */
const UNDER_NOTE = 6;
const UNDER_FAILED = 22;
/** A round button beside the picture, two on each side. */
export const TOOL = { size: 44, gap: 12 } as const;

/** How big the picture is in a window of this height. */
export function pictureSize(windowHeight: number): { readonly width: number; readonly height: number } {
  const height = Math.round(Math.min(PICTURE.most, Math.max(PICTURE.least, windowHeight * PICTURE.share)));
  return { height, width: Math.round(height * PICTURE.ratio) };
}

export interface PlayerFoldOptions {
  readonly folded: boolean;
  /** It is on its way out: the conversation takes its room back. */
  readonly away: boolean;
  readonly picture: { readonly width: number; readonly height: number };
  readonly failed: boolean;
  /** How high the bar is, and the words under the picture or in its place: none is 0. */
  readonly bar: number;
  readonly foot: number;
}

/**
 * How the player makes room for itself and folds (D-509): the conversation steps down for it and up again, and the picture
 * goes from under the bar to its round place in the bar. Under reduced motion each is in its new place at once.
 * Open, the picture stands in the middle by the layout itself and never by a measured width: that is a frame late when the
 * window changes, and a browser stops a Reel whose picture is outside the player for that frame.
 */
export function usePlayerFold({ folded, away, picture, failed, bar, foot }: PlayerFoldOptions) {
  const { reduced, timing } = useTalkMotion();
  const open = useSharedValue(1);
  const room = useSharedValue(0);
  const card = folded
    ? bar
    : failed
      ? bar + foot + UNDER_FAILED
      : bar + picture.height + UNDER + (foot === 0 ? 0 : foot + UNDER_NOTE);
  const height = useSharedValue(card);
  useEffect(() => {
    const to = (value: number) => (reduced ? value : withTiming(value, timing('slide')));
    open.set(to(folded ? 0 : 1));
    height.set(to(card));
    room.set(away && !reduced ? withTiming(0, timing('exit')) : to(away ? 0 : card));
  }, [away, card, folded, height, open, reduced, room, timing]);

  const roomStyle = useAnimatedStyle(() => ({ height: room.value }));
  const cardStyle = useAnimatedStyle(() => ({ height: height.value }));
  const pictureStyle = useAnimatedStyle(() => {
    const up = open.value;
    const between = (small: number, big: number) => small + (big - small) * up;
    return {
      left: `${String(50 * up)}%`,
      marginLeft: between(SLOT.left, -picture.width / 2),
      top: between((bar - SLOT.size) / 2 - EDGE, bar),
      width: between(SLOT.size, picture.width),
      height: between(SLOT.size, picture.height),
      borderRadius: between(SLOT.size / 2, PICTURE.corner),
    };
  }, [bar, picture.width, picture.height]);
  const shown = useAnimatedStyle(() => ({ opacity: open.value }));
  const top = bar + (picture.height - 2 * TOOL.size - TOOL.gap) / 2;
  const beside = picture.width / 2 + TOOL.gap;
  return {
    room: roomStyle,
    card: cardStyle,
    picture: pictureStyle,
    left: [shown, { top, right: '50%', marginRight: beside }],
    right: [shown, { top, left: '50%', marginLeft: beside }],
  } as const;
}
