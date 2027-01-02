import { useEffect, useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import { elementOf } from '../../display/web-only';
import type { MovingProps } from './moving.types';

/**
 * Web: a part of the page that moves with the thumb. The style is written straight to the element: sixty React renders in a second
 * would cost more than the drawing.
 */
export function Moving({ motion, placeAt, style, pointerEvents, children }: MovingProps) {
  const view = useRef<ViewInstance>(null);
  useEffect(() => {
    const element = elementOf(view.current);
    if (element === null) return undefined;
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
