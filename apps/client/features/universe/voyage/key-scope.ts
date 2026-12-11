import { createContext, type RefObject } from 'react';

/**
 * The Universe screen's own element, given by the surface to the stage under it (as `ShipHandleContext` gives the ship's
 * handle): the Universe's keys are heard only while the keyboard is inside it (`stage-keys.ts`). With none given (a
 * friend's Universe, the gallery) the stage's own element is the scope.
 */
export const KeyScopeContext = createContext<RefObject<unknown> | null>(null);
