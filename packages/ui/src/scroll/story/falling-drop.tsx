import { useEffect, useState } from 'react';
import { Animated } from 'react-native';
import { useDisplay } from '../../display/display';
import { DROP, type FallingDropProps } from './falling-drop.types';
import { ease } from './numbers';

/** Native: the drop has an animation of its own, on the thread that draws, so that the clock of the Scroll can stand still. */
export function FallingDrop({ seen, style }: FallingDropProps) {
  const { reducedMotion } = useDisplay();
  const [y] = useState(() => new Animated.Value(DROP.from));
  const falls = seen && !reducedMotion;
  useEffect(() => {
    if (!falls) return undefined;
    y.setValue(DROP.from);
    const falling = Animated.loop(
      Animated.sequence([
        Animated.timing(y, {
          toValue: DROP.to,
          duration: DROP.falls * 1000,
          easing: (share) => ease(0, 1, share),
          useNativeDriver: true,
        }),
        Animated.delay((DROP.every - DROP.falls) * 1000),
      ]),
    );
    falling.start();
    return () => falling.stop();
  }, [falls, y]);
  return reducedMotion ? null : <Animated.View style={[style, { transform: [{ translateY: y }] }]} />;
}
