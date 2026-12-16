import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  Platform,
  type HostInstance,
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
  readonly onContentSizeChange: () => void;
  /** The list itself got lower or higher: the reply bar, a longer message in the box, a phone's keyboard. */
  readonly onLayout: () => void;
  /** The person just sent something: follow it to the end. */
  readonly follow: () => void;
  /** Whether the person is reading the latest now. */
  readonly atEnd: () => boolean;
  /**
   * Opens the chat on this row when it and what follows do not fit the window; otherwise the chat opens at its end.
   * `under` is how much of the top a see-through header covers.
   */
  readonly openAt: (row: HostInstance, under: number) => void;
}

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
  const toEnd = useCallback(() => {
    if (!nearEnd.current || ref.current === null) return;
    if (Platform.OS === 'web') {
      const { list, height } = onPage(ref.current);
      list.scrollTop = Math.max(0, height - list.clientHeight);
    } else ref.current.scrollToEnd({ animated: false });
  }, []);
  useEffect(toEnd, [changeKey, toEnd]);
  return useMemo(
    () => ({
      ref,
      onContentSizeChange: toEnd,
      onLayout: toEnd,
      onScroll: (event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const height = Platform.OS === 'web' && ref.current !== null ? onPage(ref.current).height : contentSize.height;
        nearEnd.current = contentOffset.y + layoutMeasurement.height >= height - NEAR_END;
      },
      follow: () => {
        nearEnd.current = true;
      },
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
          nearEnd.current = false;
          list.scrollTop += top;
          return;
        }
        const inner = scroll.getInnerViewRef();
        if (inner === null) return;
        row.measureLayout(
          inner,
          // A place past the end stops at the end, and the scroll that follows says where the reader is.
          (_x, y) => scroll.scrollTo({ y: Math.max(0, y - under), animated: false }),
          () => undefined,
        );
      },
    }),
    [toEnd],
  );
}
