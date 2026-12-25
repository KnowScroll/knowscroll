import { useMemo } from 'react';
import { Easing, ReduceMotion, type WithTimingConfig } from 'react-native-reanimated';
import { talkMove, type TalkMoveName } from '@knowscroll/design-tokens';
import { useDisplay } from '../display/display';

export interface TalkMotion {
  /** The person has turned motion down: things fade for 150 ms and never change place or size. */
  readonly reduced: boolean;
  /** One move as Reanimated takes it. `duration` is for a move whose time depends on its length (`travelDuration`). */
  readonly timing: (name: TalkMoveName, duration?: number) => WithTimingConfig;
}

/**
 * The moves of Talk under this person's motion setting (D-502). The setting comes from `useDisplay`, like everywhere
 * else in the app. Reanimated has a setting of its own that drops an animation completely; it is switched off here,
 * because reduced motion in Talk is a short fade and not a jump.
 */
export function useTalkMotion(): TalkMotion {
  const { reducedMotion: reduced } = useDisplay();
  return useMemo(
    () => ({
      reduced,
      timing: (name, duration) => {
        const move = talkMove(name, reduced);
        return {
          duration: reduced ? move.duration : (duration ?? move.duration),
          easing: Easing.bezier(...move.easing),
          reduceMotion: ReduceMotion.Never,
        };
      },
    }),
    [reduced],
  );
}
