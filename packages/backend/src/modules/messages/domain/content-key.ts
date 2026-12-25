/** An exact content revision as the lookup key `<assetId>:<revision>`, for a page's maps of cards and series. */
export const contentKey = (ref: { readonly assetId: string; readonly assetRevision: number }): string =>
  `${ref.assetId}:${String(ref.assetRevision)}`;
