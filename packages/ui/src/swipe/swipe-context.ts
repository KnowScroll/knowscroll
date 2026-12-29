import { createContext, useContext } from 'react';
import type { SwipeHandle } from './swipe-frame.types';
import type { Ways } from './ways';

/** The frame a control is drawn in, for its keys and the actions of a screen reader. */
export interface SwipeAround extends SwipeHandle {
  readonly ways: Ways;
}

export const SwipeContext = createContext<SwipeAround | undefined>(undefined);

export const useSwipe = (): SwipeAround | undefined => useContext(SwipeContext);
