import { createContext } from 'react';

/**
 * What the screen takes from the ship and gives it (Round 7.3, "MV 2.6"): a tap on the ship opens its sheet instead of
 * calling it home, and a ship let go in empty sky is offered back by a chip, "Recentre". The surface makes one and gives it to
 * the stage through {@link ShipHandleContext}, as the crossing's fall is given (`fall-in.ts`): the stage sits under the
 * surface that your own Universe and a friend's both mount, and only your own has these words, so with none given the
 * ship does what it did (a tap calls it home).
 */
export interface ShipHandle {
  /** The ship was tapped: a touch that came down on it and went up with the hand not moved. */
  readonly onTapped: () => void;
  /**
   * The ship is loose or is not, told only when that changes (never every frame): loose is let go in empty sky, so
   * neither held by a hand nor falling into a place.
   */
  readonly onLoose: (loose: boolean) => void;
  /** Counts each press of "Recentre": the controller puts the ship home whenever this changes. */
  readonly recentre: number;
}

export const ShipHandleContext = createContext<ShipHandle | null>(null);
