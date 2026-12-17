/**
 * Whether a keyboard that makes a word out of several keys (Japanese, Chinese) is still at it. Its Enter and arrows then
 * belong to the word. Safari says `isComposing: false` of the Enter that ends one, and gives it the code 229.
 */
export function stillComposing(key: unknown): boolean {
  const { isComposing, keyCode } = key as { readonly isComposing?: boolean; readonly keyCode?: number };
  return isComposing === true || keyCode === 229;
}
