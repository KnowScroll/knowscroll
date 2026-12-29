/** Native: the platform's own selection menu cannot be given items from here, so there is no menu. Ask is on the row at the foot (D-244). */
export function SelectionMenu(_props: {
  readonly onAsk?: ((stopId: string, selected: string) => void) | undefined;
}): null {
  return null;
}
