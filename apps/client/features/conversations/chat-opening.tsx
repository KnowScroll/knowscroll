import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type HostInstance } from 'react-native';
import { SlideIn, Travel, useDisplay, type Spot } from '@knowscroll/ui';
import { usesRail } from '../shell/app-navigation';

/** A page that shows this long after the press was opened by something else. */
const FRESH_MS = 1500;
/** The header shows its own face when the flying one has had no place to go to for this long. */
const PATIENCE_MS = 600;

/** The last row that was pressed: which chat it opens, and where its face stood in the window. Nothing about anyone. */
let pressed: { readonly chatId: string; readonly from: Spot | undefined; readonly at: number } | undefined;

/** Where this stands in a browser's window, read at once: the page it stands on is about to go. */
function spotOf(node: HostInstance): Spot {
  const { left, top, width } = (node as unknown as HTMLElement).getBoundingClientRect();
  return { x: left, y: top, size: width };
}

/** Call it as a row of Talk's list opens its chat. In the app the system moves between the two pages itself. */
export function chatOpens(chatId: string, face: HostInstance | null = null): void {
  if (Platform.OS !== 'web') return;
  pressed = { chatId, from: face === null ? undefined : spotOf(face), at: Date.now() };
}

interface FaceFlight {
  /** The header's own face is not shown: the flying one is on its way to it. */
  readonly onItsWay: boolean;
  /** The header's face has its place. */
  readonly land: (place: HostInstance, face: ReactNode) => void;
}
const Flight = createContext<FaceFlight | undefined>(undefined);
/** For the header of a chat: what its face does while the chat opens. */
export const useFaceFlight = (): FaceFlight | undefined => use(Flight);

/**
 * A chat, opening (D-506). In a phone's browser one that was pressed in Talk's list slides in from the right, and the
 * friend's face flies from its row to the header. A chat that was opened in another way is simply there.
 */
export function ChatOpening({ chatId, children }: { readonly chatId: string; readonly children: ReactNode }) {
  const { width, breakpoint, reducedMotion } = useDisplay();
  const page = useRef<HostInstance>(null);
  const [opening] = useState(() =>
    pressed?.chatId === chatId && Date.now() - pressed.at < FRESH_MS && !usesRail(breakpoint) ? pressed : undefined,
  );
  // One press opens one page.
  useEffect(() => {
    pressed = undefined;
  }, []);
  const from = opening?.from;
  const [onItsWay, setOnItsWay] = useState(from !== undefined && !reducedMotion);
  const [landing, setLanding] = useState<{ readonly to: Spot; readonly face: ReactNode }>();
  const waits = onItsWay && landing === undefined;
  useEffect(() => {
    if (!waits) return;
    const enough = setTimeout(() => setOnItsWay(false), PATIENCE_MS);
    return () => clearTimeout(enough);
  }, [waits]);
  const flight = useMemo<FaceFlight>(
    () => ({
      onItsWay,
      land: (place, face) => {
        if (!waits || page.current === null) return;
        // The page is still sliding. The header's place on the page is the one that stays.
        const { x, y, size } = spotOf(place);
        const slid = spotOf(page.current);
        setLanding({ to: { x: x - slid.x, y: y - slid.y, size }, face });
      },
    }),
    [onItsWay, waits],
  );
  return (
    <View style={styles.whole}>
      <SlideIn from="right" distance={width} arrives={opening !== undefined} style={styles.fill}>
        <View ref={page} collapsable={false} style={styles.fill}>
          <Flight.Provider value={flight}>{children}</Flight.Provider>
        </View>
      </SlideIn>
      {!onItsWay || from === undefined || landing === undefined ? null : (
        <Travel from={from} to={landing.to} onArrive={() => setOnItsWay(false)} testID="flying-face">
          {landing.face}
        </Travel>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  /** What is still to the right of the window must not make the page wider. */
  whole: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
});
