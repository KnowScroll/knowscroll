/** What the stage lights while the rest dims: the systems that match what is typed, or those you share with a friend. */
import { useCallback, useMemo, useState } from 'react';
import type { UniverseView } from '../universe-layout';
import { sameSystems } from '../universe-search';

export function useSearchAnswer({
  voyage,
  searching,
  wide,
  view,
  commonOf,
}: {
  readonly voyage: boolean;
  readonly searching: boolean;
  readonly wide: boolean;
  readonly view: UniverseView;
  /** A friend's universe only: the systems you also have, and whether "What we have in common" is on. */
  readonly commonOf: { readonly on: boolean; readonly shared: readonly string[] } | undefined;
}) {
  // The new look lights the systems that hold a match for what is typed: the search card reports them.
  const [litSystems, setLitSystems] = useState<readonly string[] | null>(null);
  const keepLit = useCallback(
    (next: readonly string[] | null) => setLitSystems((current) => (sameSystems(current, next) ? current : next)),
    [],
  );
  // On a friend's whole-universe stop the sky rings the systems you share from the start, and "What we have in common"
  // dims the rest; with none shared there is nothing to show.
  const shared = voyage && view.kind === 'universe' ? commonOf?.shared : undefined;
  const sharedOn = commonOf?.on === true;
  const searchAnswer = useMemo(
    () =>
      voyage && searching && !wide
        ? { lit: litSystems }
        : shared && shared.length > 0
          ? { lit: shared, shows: sharedOn ? ('common' as const) : ('rings' as const) }
          : undefined,
    [voyage, searching, wide, litSystems, shared, sharedOn],
  );
  return { keepLit, searchAnswer };
}
