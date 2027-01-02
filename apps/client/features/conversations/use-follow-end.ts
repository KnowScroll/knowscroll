import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Platform,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

/** How close to the end still counts as "reading the latest" (px). */
const NEAR_END = 80;

/**
 * The list as the browser has it, and how high its content is. Not `scrollHeight`: while messages glide to their places
 * they are drawn further down than they are, and that counts as more to scroll.
 */
function onPage(scroll: ScrollViewInstance) {
  return {
    list: scroll.getScrollableNode() as unknown as HTMLElement,
    height: (scroll.getInnerViewRef() as unknown as HTMLElement).offsetHeight,
  };
}

/** How a chat's list keeps its newest message in view. Its screen owns it, because sending moves the list too. */
export interface FollowEnd {
  readonly ref: RefObject<ScrollViewInstance | null>;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  readonly onContentSizeChange: (width?: number, height?: number) => void;
  /** The list itself got lower or higher: the reply bar, a longer message in the box, a phone's keyboard. */
  readonly onLayout: (event?: LayoutChangeEvent) => void;
  /** The person just sent something: follow it to the end. */
  readonly follow: () => void;
  /** Whether the person is reading the latest now. */
  readonly atEnd: () => boolean;
  /**
   * Opens the chat on this row when it and what follows do not fit the window; otherwise the chat opens at its end.
   * `under` is how much of the top a see-through header covers.
   */
  readonly openAt: (row: HostInstance, under: number) => void;
  /** The newest message is out of view: the reader is further up. */
  readonly away: boolean;
  /**
   * Puts this row in the middle of what can be seen, and leaves the reader there. `under` is as in `openAt`, and `placed` is
   * called once the row is in its place.
   */
  readonly centre: (row: HostInstance, under: number, placed: () => void) => void;
  /** Brings the reader back to the newest message, and follows it from there. */
  readonly toLatest: (glide: boolean) => void;
}

/** Where a list has to stand so that a row is in the middle of what a header leaves of it. */
const middleOf = (row: { readonly y: number; readonly height: number }, tall: number, under: number): number =>
  Math.max(0, row.y - under - Math.max(0, (tall - under - row.height) / 2));

/**
 * Keeps the newest message in view for a reader who is already at the end, and leaves a reader
 * who scrolled up where they are. `changeKey` changes whenever the list grows or first appears;
 * `onContentSizeChange` covers what grows without a new message (a reaction under the newest one, a
 * time line, the reply chip going), so the newest time is never left behind the message box. A list that opens on
 * something above its messages (the room's Now strip) starts at the top, and follows only once the reader reaches the end or sends.
 */
export function useFollowEnd(changeKey: string, startAtTop = false): FollowEnd {
  const ref = useRef<ScrollViewInstance>(null);
  const nearEnd = useRef(!startAtTop);
  const [away, setAway] = useState(startAtTop);
  /** Where the list was when it was last seen or put at its end, and how high its content was then. */
  const known = useRef<{ readonly y: number; readonly height: number }>(undefined);
  /** How high the list and its content are, as an app is told. */
  const size = useRef({ list: 0, content: 0 });
  /** A row that goes to the middle as soon as both are known. */
  const waiting = useRef<() => void>(undefined);
  const reads = useCallback((latest: boolean) => {
    nearEnd.current = latest;
    setAway(!latest);
  }, []);
  const toEnd = useCallback((why: string) => {
    const say = (globalThis as { __follow?: (words: string) => void }).__follow;
    if (!nearEnd.current || ref.current === null) {
      say?.(`HOOK ${why}: not at the end, leaves it`);
      return;
    }
    say?.(`HOOK ${why}: to the end`);
    if (Platform.OS === 'web') {
      const { list, height } = onPage(ref.current);
      list.scrollTop = Math.max(0, height - list.clientHeight);
      known.current = { y: list.scrollTop, height };
    } else {
      const { list, content } = size.current;
      // Written down here, because Android leaves out a scroll event that comes soon after another.
      if (list > 0 && content > 0) known.current = { y: Math.max(0, content - list), height: content };
      ref.current.scrollToEnd({ animated: false });
    }
  }, []);
  useEffect(() => toEnd(`new key ${changeKey}`), [changeKey, toEnd]);
  return useMemo(
    () => ({
      ref,
      onContentSizeChange: (_width, height) => {
        size.current.content = height ?? size.current.content;
        waiting.current?.();
        toEnd(`size ${String(height)}`);
      },
      onLayout: (event) => {
        size.current.list = event?.nativeEvent.layout.height ?? size.current.list;
        waiting.current?.();
        toEnd(`layout ${String(event?.nativeEvent.layout.height)}`);
      },
      onScroll: (event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const height = Platform.OS === 'web' && ref.current !== null ? onPage(ref.current).height : contentSize.height;
        const { y } = contentOffset;
        const before = known.current;
        // The content has grown (letters that arrived late) and the list did not go up: that the end is further away now says
        // nothing about the reader. `onContentSizeChange` follows it.
        if (nearEnd.current && before !== undefined && height > before.height && y >= before.y) return;
        known.current = { y, height };
        reads(y + layoutMeasurement.height >= height - NEAR_END);
        (globalThis as { __follow?: (words: string) => void }).__follow?.(`HOOK hears ${String(y)} of ${String(height)}: ${nearEnd.current ? 'at the end' : 'away'}`);
      },
      follow: () => reads(true),
      atEnd: () => nearEnd.current,
      openAt: (row, under) => {
        const scroll = ref.current;
        if (scroll === null) return;
        if (Platform.OS === 'web') {
          // Read at once, before the first paint, so the chat is never seen at its end first.
          const { list } = onPage(scroll);
          const at = (row as unknown as HTMLElement).getBoundingClientRect().top - list.getBoundingClientRect().top;
          const top = at - under;
          if (list.scrollTop + top >= list.scrollHeight - list.clientHeight) return;
          reads(false);
          list.scrollTop += top;
          return;
        }
        const inner = scroll.getInnerViewRef();
        if (inner === null) return;
        known.current = undefined;
        row.measureLayout(
          inner,
          // A place past the end stops at the end, and the scroll that follows says where the reader is.
          (_x, y) => scroll.scrollTo({ y: Math.max(0, y - under), animated: false }),
          () => undefined,
        );
      },
      away,
      centre: (row, under, placed) => {
        const scroll = ref.current;
        if (scroll === null) return;
        if (Platform.OS === 'web') {
          // Read at once, before the first paint, as in `openAt`.
          const { list, height } = onPage(scroll);
          const box = (row as unknown as HTMLElement).getBoundingClientRect();
          const y = box.top - list.getBoundingClientRect().top + list.scrollTop;
          list.scrollTop = middleOf({ y, height: box.height }, list.clientHeight, under);
          known.current = { y: list.scrollTop, height };
          reads(list.scrollTop + list.clientHeight >= height - NEAR_END);
          placed();
          return;
        }
        const inner = scroll.getInnerViewRef();
        if (inner === null) return;
        known.current = undefined;
        nearEnd.current = false;
        row.measureLayout(
          inner,
          (_x, y, _width, height) => {
            waiting.current = () => {
              const { list, content } = size.current;
              if (list === 0 || content === 0) return;
              waiting.current = undefined;
              const to = middleOf({ y, height }, list, under);
              scroll.scrollTo({ y: to, animated: false });
              reads(to + list >= content - NEAR_END);
              placed();
            };
            waiting.current();
          },
          // It is not in the list any more: the reader is at the newest message.
          () => {
            reads(true);
            placed();
          },
        );
      },
      toLatest: (glide) => {
        (globalThis as { __follow?: (words: string) => void }).__follow?.('HOOK command: to the latest');
        const scroll = ref.current;
        reads(true);
        known.current = undefined;
        if (scroll === null) return;
        if (Platform.OS === 'web') {
          const { list, height } = onPage(scroll);
          // Its own `scrollTo`: React Native Web puts another one on the element.
          scroll.scrollTo({ y: Math.max(0, height - list.clientHeight), animated: glide });
        } else scroll.scrollToEnd({ animated: glide });
      },
    }),
    [away, reads, toEnd],
  );
}
