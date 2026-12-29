/// <reference types="expo/types" />

/** Metro resolves a font import to an asset module ID. */
declare module '*.ttf' {
  const asset: number;
  export default asset;
}

/** The fonts the web app downloads (`packages/design-tokens/fonts/`), the same way. */
declare module '*.woff2' {
  const asset: number;
  export default asset;
}
