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
