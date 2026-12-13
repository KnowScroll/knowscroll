import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDisplay } from '@knowscroll/ui';
import { usesRail } from '../../shell/app-navigation';
import type { SafeInsets } from './stage-room';

/**
 * What a notch or camera cutout takes from the Universe's two sides, in points (landscape on a phone with the page drawn
 * edge to edge: `viewport-fit=cover`, `public/index.html`); 0 and 0 in portrait and wherever there is none. The sky draws under
 * it; the chrome, the rail, the names and the buttons stand inside it. On a tablet or desktop the shell's rail takes the left
 * side and the screens start after it with the left inset already added (`app/(tabs)/_layout.tsx`), so only the right is left.
 */
export function useSideInsets(): SafeInsets {
  const insets = useSafeAreaInsets();
  const { breakpoint } = useDisplay();
  return { left: usesRail(breakpoint) ? 0 : insets.left, right: insets.right };
}
