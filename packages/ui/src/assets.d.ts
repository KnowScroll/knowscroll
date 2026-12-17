/** Metro resolves a picture import to an asset, which an `Image` takes as its source. */
declare module '*.gif' {
  const asset: import('react-native').ImageSourcePropType;
  export default asset;
}

declare module '*.png' {
  const asset: import('react-native').ImageSourcePropType;
  export default asset;
}

/** The one build that is used: it draws on a canvas, and holds no `eval`. */
declare module 'lottie-web/build/player/lottie_light_canvas' {
  const player: import('./emoji/kept-pictures').EmojiPlayer;
  export default player;
}
