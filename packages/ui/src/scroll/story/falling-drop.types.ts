import type { StyleProp, ViewStyle } from 'react-native';
import type { Motion } from './motion';

/** The drop beside the minutes on a cover: the page goes on below. A fall takes `falls` of every `every` seconds. */
export const DROP = { from: -10, to: 26, falls: 1.33, every: 1.9 };

export interface FallingDropProps {
  /** Its clock lets the drop fall on the web. */
  readonly motion: Motion;
  /** The cover is seen and nothing lies over it. A phone starts and stops the drop by this. */
  readonly seen: boolean;
  readonly style: StyleProp<ViewStyle>;
}
