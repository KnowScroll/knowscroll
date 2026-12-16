import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ownOpacity } from './own-opacity';
import { useTalkMotion } from './use-talk-motion';

export interface AppearProps {
  /** Whether it is there. Turning it off makes it leave first; its children go when it has left. */
  readonly show?: boolean | undefined;
  /** False for something that was already there when its screen opened: it is in its place at once. It still leaves. */
  readonly arrives?: boolean | undefined;
  /** Waits before arriving, for things that arrive one after another (`talkTiming.stagger`). */
  readonly delay?: number | undefined;
  /** How long it takes to leave, in ms, when that is not the usual time. */
  readonly leaveFor?: number | undefined;
  /** It has left. Called once for each time it leaves, and not if it is shown again before that. */
  readonly onGone?: (() => void) | undefined;
  /** Its own look and place, but not `transform`: the move sets that. Set `transformOrigin` to grow from a corner. */
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string | undefined;
  readonly children?: ReactNode;
}

/** How far a piece is from its place, and how big it is, before it arrives. */
interface Away {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

const inPlace: Away = { x: 0, y: 0, scale: 1 };
const small: Away = { x: 0, y: 0, scale: 0.6 };

function Appear({
  move,
  away,
  show = true,
  arrives = true,
  delay = 0,
  leaveFor,
  onGone,
  style,
  testID,
  children,
}: AppearProps & { readonly move: 'pop' | 'slide' | 'fade'; readonly away: Away }) {
  const { reduced, timing } = useTalkMotion();
  const [present, setPresent] = useState(show);
  if (show && !present) setPresent(true);
  /** 0 away, 1 in its place. A pop goes a little past 1 and comes back. */
  const arrived = useSharedValue(show && !arrives ? 1 : 0);

  const gone = useEffectEvent(() => {
    setPresent(false);
    onGone?.();
  });

  useEffect(() => {
    if (!present) return;
    // The news comes from the UI thread, so it can be late: once this has been shown again, it no longer counts.
    let current = true;
    const leave = () => {
      if (current) gone();
    };
    arrived.value = show
      ? withDelay(delay, withTiming(1, timing(move)), ReduceMotion.Never)
      : withTiming(0, timing('exit', leaveFor), (finished) => {
          if (finished === true) scheduleOnRN(leave);
        });
    return () => {
      current = false;
      cancelAnimation(arrived);
    };
  }, [arrived, delay, leaveFor, move, present, show, timing]);

  const { x, y, scale } = reduced ? inPlace : away;
  const opacity = ownOpacity(style);
  const pose = useAnimatedStyle(() => {
    const left = 1 - arrived.value;
    return {
      opacity: opacity * Math.min(1, arrived.value),
      transform: [{ translateX: x * left }, { translateY: y * left }, { scale: 1 - (1 - scale) * left }],
    };
  }, [opacity, x, y, scale]);

  if (!present) return null;
  return (
    <Animated.View testID={testID} style={[style, pose]}>
      {children}
    </Animated.View>
  );
}

/** Pops in: a message, a reaction, a chip, a badge. Grows a little past its size, then settles. */
export function PopIn(props: AppearProps) {
  return <Appear {...props} move="pop" away={small} />;
}

/** Fades in where it is: a veil, a label, Sent and Seen. */
export function FadeIn(props: AppearProps) {
  return <Appear {...props} move="fade" away={inPlace} />;
}

export interface SlideInProps extends AppearProps {
  /** The side it comes from and goes back to. */
  readonly from: 'top' | 'bottom' | 'left' | 'right';
  /** How far away it starts, in px. A sheet passes its own height. */
  readonly distance?: number | undefined;
}

/** Slides in from one side and back out to it: a sheet, a screen, a menu, a banner. */
export function SlideIn({ from, distance = 24, ...props }: SlideInProps) {
  const away: Away = {
    x: from === 'left' ? -distance : from === 'right' ? distance : 0,
    y: from === 'top' ? -distance : from === 'bottom' ? distance : 0,
    scale: 1,
  };
  return <Appear {...props} move="slide" away={away} />;
}
