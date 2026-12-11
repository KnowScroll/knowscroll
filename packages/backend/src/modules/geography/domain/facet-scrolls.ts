/** One support the trusted coverage read proved, as far as a facet's Scrolls need it. */
export interface ProvedSupport {
  readonly topicId: string;
  readonly facetId: string;
  readonly meaningSha256: string;
  readonly explanationUnitId: string;
}

/**
 * The units the person's reading proved under one facet, in the order they first read them (#977). `firstReads` lists the units that
 * index keys hold, already in that order; a unit stays only when some support the trusted read proved names exactly this topic,
 * facet and unit with a meaning the catalogue still accepts. An index key without such a proof (content withdrawn, a facet whose
 * meaning changed, a read that observed nothing) is dropped, never trusted. Each unit once. Pure.
 */
export function provedReadUnits(
  firstReads: readonly string[],
  supports: readonly ProvedSupport[],
  facet: { readonly topicId: string; readonly facetId: string },
  acceptsMeaning: (meaningSha256: string) => boolean,
): string[] {
  const proved = new Set(
    supports
      .filter(
        (support) =>
          support.topicId === facet.topicId &&
          support.facetId === facet.facetId &&
          acceptsMeaning(support.meaningSha256),
      )
      .map((support) => support.explanationUnitId),
  );
  return [...new Set(firstReads)].filter((unit) => proved.has(unit));
}

/** One Scroll as the client is given it: the address that opens it and its title. */
export interface ListedFacetScroll {
  readonly assetId: string;
  readonly title: string;
}

/**
 * Bounds a facet's read Scrolls (#977): the first `limit` in the order given (the order first read), each with its title cut to the
 * contract's length. The bound is on the list alone: `more` is never raised for the Scrolls cut off, because it speaks of Scrolls the
 * person has not read, and these were read. Pure.
 */
export function boundedFacetScrolls<T extends ListedFacetScroll>(
  read: readonly T[],
  limit: number,
  titleLength: number,
): ListedFacetScroll[] {
  return read.slice(0, limit).map((scroll) => ({ assetId: scroll.assetId, title: scroll.title.slice(0, titleLength) }));
}
