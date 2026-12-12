/**
 * One released Scroll of the library mapped to a facet, as the facet's reading sees it: the asset a reader opens, the explanation
 * unit it carries, its title, and the meaning identity its mapping pinned for the facet. Shared, nonpersonal.
 */
export interface ReleasedFacetScroll {
  readonly assetId: string;
  readonly explanationUnitId: string;
  readonly title: string;
  readonly meaningSha256: string;
}

/** A Scroll the person read under the facet and that can still be opened. */
export interface ReadFacetScroll {
  readonly explanationUnitId: string;
  readonly assetId: string;
  readonly title: string;
}

/**
 * What the library says about one facet to a reader who has read some of its units (#977). `read` names only the Scrolls of
 * units the reader read. `hasUnread` says whether a released Scroll of another unit exists, and is all the rest reveals: the
 * unread Scrolls are never named or counted (D-078, D-491).
 */
export interface FacetScrollsRead {
  readonly read: readonly ReadFacetScroll[];
  readonly hasUnread: boolean;
}

/**
 * Splits a facet's released Scrolls by what the reader read. A binding counts only while the catalogue still accepts the meaning it
 * pinned (`acceptsMeaning`): a facet whose meaning changed since the Scroll was mapped is not supplied by it. One explanation unit is
 * one explanation however many Scrolls carry it (a variant, a format twin), so the first of the rows given (the oldest, by the
 * order the caller reads them in) stands for the unit, and a unit counts once. `read` follows the order of `readUnits`, which the
 * caller gives in the order the person first read them; a unit read that has no released Scroll is absent. Pure.
 */
export function splitFacetScrolls(
  released: readonly ReleasedFacetScroll[],
  readUnits: readonly string[],
  acceptsMeaning: (meaningSha256: string) => boolean,
): FacetScrollsRead {
  const byUnit = new Map<string, ReleasedFacetScroll>();
  for (const scroll of released)
    if (acceptsMeaning(scroll.meaningSha256) && !byUnit.has(scroll.explanationUnitId))
      byUnit.set(scroll.explanationUnitId, scroll);
  const wanted = new Set(readUnits);
  const read = [...new Set(readUnits)].flatMap((explanationUnitId): ReadFacetScroll[] => {
    const scroll = byUnit.get(explanationUnitId);
    return scroll ? [{ explanationUnitId, assetId: scroll.assetId, title: scroll.title }] : [];
  });
  return { read, hasUnread: [...byUnit.keys()].some((unit) => !wanted.has(unit)) };
}
