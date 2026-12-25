/**
 * What the stage's own element listens to: the web's wheel and mouse and the Universe's keys; and focus back to it, and
 * where it stands in the window.
 */
import { useContext, useEffect, useRef, type ComponentRef } from 'react';
import { Platform, type View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { SceneProps } from '../scene-parts';
import { KeyScopeContext } from './key-scope';
import { useStageKeys } from './use-stage-keys';
import type { VoyageController } from './voyage-controller';

/** The ref for the stage's element, with what is done through it. */
export function useStageElement(controller: VoyageController, state: SceneProps['state']) {
  const stage = useRef<ComponentRef<typeof View>>(null);
  // The button "You are here" goes with the web stop it stands in: the keyboard goes back to the stage, as when the ship's sheet closes.
  const focusStage = () => {
    if (Platform.OS !== 'web') return;
    requestAnimationFrame(() => (stage.current as unknown as HTMLElement | null)?.focus?.());
  };
  // The web's wheel: the camera follows it, and each whole step (one mouse notch) moves a stop (`wheel-steps.ts`).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = stage.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      controller.wheel(event.deltaY, event.deltaMode, event.ctrlKey);
    };
    // A mouse button down ends what the wheel or a pinch was still to move (a touch's start ends it in the controller).
    const down = () => controller.interrupt();
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('pointerdown', down);
    return () => {
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('pointerdown', down);
    };
  }, [controller]);
  // The Universe's keys work wherever the keyboard is on this screen, not only on the stage (`stage-keys.ts`). They are off
  // while another tab is in front and while a search, list, settings or map covers the sky.
  const inFront = useIsFocused();
  const keyScope = useContext(KeyScopeContext);
  useStageKeys(
    (name) => controller.key(name),
    inFront && (state.overlay === null || state.overlay === 'place'),
    () => (keyScope?.current ?? stage.current) as HTMLElement | null,
  );
  const measure = () => {
    const node = stage.current as unknown as {
      measureInWindow?: (callback: (x: number, y: number) => void) => void;
    } | null;
    node?.measureInWindow?.((x, y) => controller.setOrigin(x, y));
  };
  return { stage, focusStage, inFront, measure };
}
