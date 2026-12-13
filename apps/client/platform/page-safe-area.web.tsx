import { useEffect, useState, type ReactNode } from 'react';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

/**
 * Web: the page's real safe-area insets, for the whole app. Expo Router's web `SafeAreaProvider` gives zero insets always (it
 * does not measure, so a streamed page is never discarded), which was harmless while the page stayed inside the safe area.
 * The page now draws edge to edge (`viewport-fit=cover`, `public/index.html`), so a phone's notch, camera cutout and home
 * indicator take real space, and every screen's `useSafeAreaInsets()` must say how much. This reads CSS `env(safe-area-inset-*)`
 * once, at mount (the app is a single-page export, so the page exists), and again when the window changes size or turns,
 * which is when a browser changes them. With no notch (a desktop, a phone in portrait with its browser bars) every inset is 0.
 */
export function PageSafeArea({ children }: { readonly children: ReactNode }) {
  const [insets, setInsets] = useState<EdgeInsets>(readPageInsets);
  useEffect(() => {
    // A resize or a turn comes as a burst of events: the page is read once a frame, outside the state update.
    let frame = 0;
    const read = () => {
      frame = 0;
      const next = readPageInsets();
      setInsets((now) => (sameInsets(now, next) ? now : next));
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(read);
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    // The page may have been given insets between the first render and now.
    read();
    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, []);
  return <SafeAreaInsetsContext.Provider value={insets}>{children}</SafeAreaInsetsContext.Provider>;
}

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Whole points from a computed length ("59px"); anything else is none. */
export function pointsOf(length: string | null | undefined): number {
  const value = Number.parseFloat(length ?? '');
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

export const sameInsets = (a: EdgeInsets, b: EdgeInsets): boolean =>
  a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** The page's insets now, read from a hidden element whose padding is `env(safe-area-inset-*)`; none where there is no document. */
export function readPageInsets(): EdgeInsets {
  if (typeof document === 'undefined' || document.body === null) return NONE;
  const probe = document.createElement('div');
  const { style } = probe;
  style.position = 'fixed';
  style.width = '0';
  style.height = '0';
  style.visibility = 'hidden';
  style.paddingTop = 'env(safe-area-inset-top)';
  style.paddingRight = 'env(safe-area-inset-right)';
  style.paddingBottom = 'env(safe-area-inset-bottom)';
  style.paddingLeft = 'env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const read = window.getComputedStyle(probe);
  const insets = {
    top: pointsOf(read.paddingTop),
    right: pointsOf(read.paddingRight),
    bottom: pointsOf(read.paddingBottom),
    left: pointsOf(read.paddingLeft),
  };
  probe.remove();
  return sameInsets(insets, NONE) ? NONE : insets;
}
