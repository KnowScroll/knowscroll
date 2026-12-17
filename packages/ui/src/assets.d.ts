/** Metro resolves a picture import to an asset, which an `Image` takes as its source. */
declare module '*.gif' {
  import type { ImageSourcePropType } from 'react-native';
  const asset: ImageSourcePropType;
  export default asset;
}

declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';
  const asset: ImageSourcePropType;
  export default asset;
}

/** The one build that is used: it draws on a canvas, and holds no `eval`. */
declare module 'lottie-web/build/player/lottie_light_canvas' {
  import type { LottiePlayer } from 'lottie-web';
  const player: LottiePlayer;
  export default player;
}
