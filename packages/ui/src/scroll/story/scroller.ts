/** The element that scrolls behind a React Native Web `ScrollView`, or null on native. */
export function scrollableNodeOf(scroller: { readonly current: unknown }): HTMLElement | null {
  const view = scroller.current as { readonly getScrollableNode?: () => unknown } | null;
  const node = view?.getScrollableNode?.();
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null;
}
