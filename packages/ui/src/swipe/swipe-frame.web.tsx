import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { besideStyle } from './beside-style';
import { listenTo, type Listening } from './listen.web';
import { pictureOf } from './picture.web';
import { SwipeContext } from './swipe-context';
import type { SwipeFrameProps } from './swipe-frame.types';
import { SwipeWord } from './swipe-word';
import { useArrival, useSwipeDriver } from './use-swipe-driver';

/** Where the fingers of a frame with `startsIn="area"` count. */
const AreaContext = createContext<(area: Element | null) => void>(() => undefined);

/**
 * Web: what it holds follows a finger up, down and sideways, and leaves or comes back when the finger lifts. The rules are in
 * `ways.ts` and `swipe.ts`. A swipe may begin on a picture, a link or a button; a tap still reaches it.
 */
export function SwipeFrame(props: SwipeFrameProps) {
  const { children, ways, itemKey, startsIn = 'anywhere', mouseDrags = false, wheelTurns = false, testID } = props;
  const { beside = {}, ground, foot = 0 } = props;
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef<HTMLDivElement>(null);
  const area = useRef<Element>(null);
  const setArea = useCallback((element: Element | null) => {
    area.current = element;
  }, []);
  const { driver, words, shown } = useSwipeDriver(props);
  const neighbour = shown === undefined ? undefined : beside[shown];
  const around = useMemo(() => ({ go: driver.go, ways }), [driver, ways]);
  const listening = useRef<Listening>({ mouseDrags, wheelTurns, startsIn: () => false });
  useLayoutEffect(() => {
    listening.current = {
      mouseDrags,
      wheelTurns,
      // The frame itself is under a quick finger while the next picture is still on its way in.
      startsIn: (target) =>
        startsIn === 'anywhere' || target === root.current || area.current?.contains(target) === true,
    };
  });
  useLayoutEffect(() => {
    if (root.current === null || moving.current === null) return undefined;
    driver.place(pictureOf(moving.current));
    return listenTo(root.current, driver, () => listening.current);
  }, [driver]);
  useArrival(driver, itemKey);
  return (
    <SwipeContext.Provider value={around}>
      <AreaContext.Provider value={setArea}>
        <div ref={root} style={{ ...frame, backgroundColor: ground }} data-testid={testID}>
          <div ref={moving} style={{ ...filled, position: 'relative' }}>
            {/* Keyed, so that a neighbour that becomes the picture stays the same element: nothing is drawn again. */}
            {[
              <div key={itemKey} style={filled}>
                {children}
              </div>,
              shown === undefined || neighbour === undefined ? null : (
                <div
                  key={neighbour.key}
                  ref={neighbour.peek === undefined ? undefined : clearUp}
                  style={{ ...filled, ...besideStyle(shown, neighbour) }}
                  data-testid="swipe-beside"
                  aria-hidden
                  inert
                >
                  {neighbour.draw()}
                </div>
              ),
            ]}
          </div>
          <SwipeWord words={words} foot={foot} />
        </div>
      </AreaContext.Provider>
    </SwipeContext.Provider>
  );
}

export function SwipeArea({ children }: { readonly children: ReactNode }) {
  return (
    <div ref={useContext(AreaContext)} style={filled}>
      {children}
    </div>
  );
}

/** Where some of it is on the screen already, it comes over that softly: the same picture with other words. */
const CLEARS_MS = 140;
const clearUp = (element: HTMLElement | null) => {
  element?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CLEARS_MS });
};

const filled: CSSProperties = { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0 };
const frame: CSSProperties = {
  ...filled,
  position: 'relative',
  // Not `hidden`: that is a box that can scroll, and the focus going to a button in a picture on its way in would scroll it.
  overflow: 'clip',
  touchAction: 'var(--ks-swipe-screen, pinch-zoom)',
};
