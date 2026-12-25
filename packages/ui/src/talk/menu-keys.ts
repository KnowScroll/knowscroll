const steps: Readonly<Record<string, (at: number, last: number) => number>> = {
  ArrowDown: (at, last) => (at === last ? 0 : at + 1),
  ArrowUp: (at, last) => (at <= 0 ? last : at - 1),
  Home: () => 0,
  End: (_at, last) => last,
};

/** Moves the keyboard's focus through the actions of a menu on the web. Says whether the key was one for that. */
export function moveInMenu(menu: HTMLElement, key: string): boolean {
  const step = steps[key];
  if (step === undefined) return false;
  const actions = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = actions.indexOf(menu.ownerDocument.activeElement as HTMLElement);
  actions[step(at, actions.length - 1)]?.focus();
  return true;
}

/**
 * Space presses the action that has the focus, as Enter does: react-native-web gives that to buttons only. Says whether
 * the key was that. A key that is held presses once.
 */
export function pressInMenu(
  on: HTMLElement,
  { key, repeat }: { readonly key: string; readonly repeat: boolean },
): boolean {
  const action = key === ' ' ? on.closest<HTMLElement>('[role="menuitem"]') : null;
  if (action !== null && !repeat) action.click();
  return action !== null;
}
