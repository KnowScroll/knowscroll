import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { Look, Motion } from './motion';

/** How a part of the page looks at one moment: how clear it is and how far it stands from its place. */
export interface Place {
  readonly opacity: number;
  readonly x?: number;
  readonly y?: number;
  readonly scaleX?: number;
  /** A control that is not there now: it cannot be pressed or reached. Words are only faded, so that a screen reader still finds them. */
  readonly gone?: boolean;
}

export interface MovingProps {
  readonly motion: Motion;
  readonly placeAt: (look: Look) => Place;
  readonly style?: StyleProp<ViewStyle>;
  readonly pointerEvents?: 'none' | 'box-none' | 'auto';
  readonly children?: ReactNode;
}
