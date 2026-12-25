/** The animated steps between views on a phone (D-114): the stage size they play on, and chrome beside what it replaces. */
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SceneLook } from '@knowscroll/scene-core';
import { Reveal, type Rising } from '../animation/animated';
import type { AnimationPlayer } from '../animation/player';
import { stepChrome } from '../animation/step-chrome';
import { useUniverseAnimation } from '../animation/use-universe-animation';
import { globePlacement } from '../planet/planet-globe';
import type { Size, UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';

export function useStageSteps({
  session,
  view,
  looks,
  state,
  simple,
  wide,
  voyage,
}: {
  readonly session: UniverseMapSession;
  readonly view: UniverseView;
  readonly looks: readonly SceneLook[] | undefined;
  readonly state: UniverseViewState;
  readonly simple: boolean;
  readonly wide: boolean;
  readonly voyage: boolean;
}) {
  // The three steps down are animated (D-114); none plays under reduced motion, with Simple drawing or on the desktop layout (D02).
  const [stageSize, setStageSize] = useState<Size>({ width: 390, height: 640 });
  const placement = useMemo(() => {
    const { x, y, diameter } = globePlacement(stageSize);
    return { x, y, radius: diameter / 2 };
  }, [stageSize]);
  const animation = useUniverseAnimation({
    session,
    view,
    looks,
    enabled: !state.reducedMotion && !simple && !wide && !voyage,
    globe: placement,
  });
  const step = animation.active;
  const stepKind = step?.kind;
  const chrome = useMemo(
    () => (stepKind === undefined ? undefined : stepChrome(stepKind, stageSize)),
    [stepKind, stageSize],
  );
  // The screen being left stays on screen, fading, under the destination's chrome as it rises (design: "Rules for all of them").
  const leaving = step?.from;
  return { stageSize, setStageSize, animation, chrome, leaving };
}

/**
 * A piece of chrome and, while an animation plays, the one it replaces: the old one stays on screen
 * fading out, drawn over the same place, while the new one rises in. Outside an animation it is just
 * the piece, so nothing inside it is ever mounted again when an animation starts or ends.
 */
export function ChromeSlot({
  player,
  now,
  was,
  into,
  out,
  fill = false,
}: {
  readonly player: AnimationPlayer;
  readonly now: ReactNode;
  readonly was: ReactNode | undefined;
  readonly into: ((t: number) => Rising) | undefined;
  readonly out: ((t: number) => Rising) | undefined;
  /** The piece positions itself against the whole stage (the globe's title). */
  readonly fill?: boolean;
}) {
  return (
    <View pointerEvents="box-none" style={fill ? StyleSheet.absoluteFill : undefined}>
      <Reveal player={player} rising={into} {...(fill ? { style: StyleSheet.absoluteFill } : {})}>
        {now}
      </Reveal>
      {was === undefined ? null : (
        <Reveal player={player} rising={out} style={styles.leaving} inert>
          {was}
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  leaving: { position: 'absolute', left: 0, right: 0, top: 0 },
});
