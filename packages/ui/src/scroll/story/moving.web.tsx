import { useEffect, useRef, type ReactNode } from 'react';
import { View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import type { Look, Motion } from './motion';

/** How a part of the page looks at one moment: how clear it is and how far it stands from its place. */
export interface Place {
  readonly opacity: number;
  readonly x?: number;
  readonly y?: number;
  readonly scaleX?: number;
  /** A control that is not there now: it cannot be pressed or reached. Words are only faded, so that a screen reader still finds them. */
  readonly gone?: boolean;
}

/**
 * Web: a part of the page that moves with the thumb. The style is written straight to the element: sixty React renders in a second
 * would cost more than the drawing.
 */
export function Moving({
  motion,
  placeAt,
  style,
  pointerEvents,
  children,
}: {
  readonly motion: Motion;
  readonly placeAt: (look: Look) => Place;
  readonly style?: StyleProp<ViewStyle>;
  readonly pointerEvents?: 'none' | 'box-none' | 'auto';
  readonly children?: ReactNode;
}) {
  const view = useRef<ViewInstance>(null);
  useEffect(() => {
    const element: unknown = view.current;
    if (!(element instanceof HTMLElement)) return undefined;
    let before = '';
    return motion.follow((look) => {
      const { opacity, x = 0, y = 0, scaleX = 1, gone = false } = placeAt(look);
      const transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scaleX(${scaleX.toFixed(4)})`;
      const now = `${opacity.toFixed(3)} ${transform} ${String(gone)}`;
      if (now === before) return;
      before = now;
      element.style.opacity = opacity.toFixed(3);
      element.style.transform = transform;
      element.style.visibility = gone ? 'hidden' : 'visible';
    });
  }, [motion, placeAt]);
  return (
    <View ref={view} style={style} pointerEvents={pointerEvents}>
      {children}
    </View>
  );
}
