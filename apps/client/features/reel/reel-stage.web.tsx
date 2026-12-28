import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { SwipeArea, useSwipe, wayOfKey } from '@knowscroll/ui';
import type { ReelStageProps } from './reel-stage';

/**
 * A move replaces the stage (each Reel is its own element), which would drop focus to the page. A stage that held focus when it went
 * away leaves a short-lived note, and the next stage to mount takes focus, so the next key press lands.
 */
const FOCUS_HANDOVER_MS = 3000;
/** A finger held still on the video this long opens the feedback menu (P03). */
const LONG_PRESS_MS = 500;
/** A pointer that moves further than this is a swipe, not a hold. */
const HOLD_SLOP = 10;
/** The contextmenu event a phone raises after its own long press must not open the menu a second time. */
const MENU_DEBOUNCE_MS = 700;
let focusHandoverUntil = 0;

function useFocusHandover() {
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = stage.current;
    if (node !== null && Date.now() < focusHandoverUntil) {
      focusHandoverUntil = 0;
      // Only when focus has nowhere to be: never pull it from a control the person has since moved to.
      const holder = document.activeElement;
      if (holder === null || holder === document.body) node.focus({ preventScroll: true });
    }
    return () => {
      if (node?.contains(document.activeElement) === true) focusHandoverUntil = Date.now() + FOCUS_HANDOVER_MS;
    };
  }, []);
  return stage;
}

/** The menu opens after a held finger or on the browser's own menu event, whichever is first, and only once. */
function useHeldMenu(onMenu: (() => void) | undefined) {
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | undefined; x: number; y: number; openedAt: number }>({
    timer: undefined,
    x: 0,
    y: 0,
    openedAt: 0,
  });
  const release = () => {
    clearTimeout(hold.current.timer);
    hold.current.timer = undefined;
  };
  useEffect(() => release, []);
  const open = () => {
    release();
    if (onMenu === undefined || Date.now() - hold.current.openedAt < MENU_DEBOUNCE_MS) return;
    hold.current.openedAt = Date.now();
    onMenu();
  };
  return {
    open,
    release,
    begin: (event: PointerEvent) => {
      release();
      if (!event.isPrimary || event.pointerType !== 'touch') return;
      hold.current.x = event.clientX;
      hold.current.y = event.clientY;
      hold.current.timer = setTimeout(open, LONG_PRESS_MS);
    },
    drift: (event: PointerEvent) => {
      const { x, y } = hold.current;
      if (Math.abs(event.clientX - x) > HOLD_SLOP || Math.abs(event.clientY - y) > HOLD_SLOP) release();
    },
  };
}

/** Web: the video itself, where a swipe begins (`ReelSwipe`), with its keys and its menu. Player controls stay outside. */
export function ReelStage({ children, onToggle, onMenu }: ReelStageProps) {
  const stage = useFocusHandover();
  const menu = useHeldMenu(onMenu);
  const swipe = useSwipe();
  const onKeyDown = (event: KeyboardEvent) => {
    // The stage and its own play/pause button are the "Reel navigation" focus stops; any other
    // control inside keeps its own keys.
    const target = event.target as Element;
    const onStage = target === event.currentTarget || target.hasAttribute('data-ks-playback-toggle');
    // Alt+Arrow is the browser's Back and Forward; Ctrl and Cmd are the person's own shortcuts.
    if (!onStage || event.altKey || event.ctrlKey || event.metaKey) return;
    const way = wayOfKey(event.key);
    if (onMenu !== undefined && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) menu.open();
    else if (event.key === ' ' && target === event.currentTarget && onToggle) onToggle();
    // A key that is held down is one move.
    else if (way !== undefined) {
      if (!event.repeat) swipe?.go(way);
    } else return;
    event.preventDefault();
  };
  return (
    <div
      ref={stage}
      style={{ display: 'flex', flex: 1, minHeight: 0, userSelect: 'none' }}
      data-testid="reel-navigation-stage"
      tabIndex={0}
      role="group"
      aria-label="Reel navigation"
      onContextMenu={(event) => {
        if (onMenu === undefined) return;
        event.preventDefault();
        menu.open();
      }}
      onKeyDown={onKeyDown}
      onPointerDown={menu.begin}
      onPointerMove={menu.drift}
      onPointerUp={menu.release}
      onPointerCancel={menu.release}
      // The frame has the finger now: it is a swipe, and no more of it comes past here.
      onLostPointerCapture={menu.release}
    >
      <SwipeArea>{children}</SwipeArea>
    </div>
  );
}
