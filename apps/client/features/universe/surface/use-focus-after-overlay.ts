/** On a desktop the keyboard goes back to what opened Browse or Settings once that has closed (web). */
import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, type View } from 'react-native';
import type { UniverseViewState } from '../universe-session';

export function useFocusAfterOverlay({
  surface,
  state,
  wide,
  mapOpen,
  desktopTools,
  simple,
}: {
  readonly surface: RefObject<ComponentRef<typeof View> | null>;
  readonly state: UniverseViewState;
  readonly wide: boolean;
  readonly mapOpen: boolean;
  readonly desktopTools: boolean;
  readonly simple: boolean;
}) {
  const previousOverlay = useRef(state.overlay);
  useEffect(() => {
    const previous = previousOverlay.current;
    previousOverlay.current = state.overlay;
    if (Platform.OS !== 'web' || !wide || (state.overlay !== null && state.overlay !== 'place') || mapOpen) return;
    const trigger =
      previous === 'settings'
        ? 'universe-settings'
        : previous === 'outline' || previous === 'search'
          ? // The new look's desktop opens Browse from the search circle (#951): the keyboard goes back to it.
            desktopTools && !simple
            ? 'universe-search'
            : 'universe-browse'
          : undefined;
    if (!trigger) return;
    // Wait until the modal has released its focus trap and the map's own focus effect has run.
    // A stop with no search circle (past your rim) has no trigger on screen: the Browse chip, if any, takes it.
    const frame = requestAnimationFrame(() => {
      const root = surface.current as unknown as HTMLElement | null;
      (
        root?.querySelector<HTMLElement>(`[data-testid="${trigger}"]`) ??
        root?.querySelector<HTMLElement>('[data-testid="universe-browse"]')
      )?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [state.overlay, wide, mapOpen, desktopTools, simple, surface]);
}
