/// <reference types="expo/types" />
/// <reference path="../../packages/ui/src/assets.d.ts" />

/** Metro resolves a font import to an asset module ID. */
declare module '*.ttf' {
  const asset: number;
  export default asset;
}

/** The picture styles' fonts (`packages/design-tokens/fonts/`), the same way. */
declare module '*.woff2' {
  const asset: number;
  export default asset;
}
