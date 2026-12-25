/** The screen's own box, and the way the keyboard is given back to one of its controls. */
import { useRef, type ComponentRef } from 'react';
import { Platform, type View } from 'react-native';

export function useSurfaceFocus() {
  const surface = useRef<ComponentRef<typeof View>>(null);
  // Gives the keyboard to a control of this screen by its test id, once the drawing that held it has gone.
  const focusInSurface = (testId: string) => {
    if (Platform.OS !== 'web') return;
    requestAnimationFrame(() =>
      (surface.current as unknown as HTMLElement | null)
        ?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
        ?.focus(),
    );
  };
  const focusStage = () => focusInSurface('voyage-stage');
  return { surface, focusInSurface, focusStage };
}
