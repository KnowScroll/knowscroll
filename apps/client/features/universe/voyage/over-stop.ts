import { createContext } from 'react';

/**
 * What the screen asks of its surface when Back or Escape comes at the web stop: put away the sheet the surface keeps in
 * its own state (the ship's), and say whether there was one. The session's own cards and picks are the session's to close
 * (`somethingOpen`); a sheet of the surface's is not in it. The surface says how while one is open (`set`) and takes it
 * back when it goes. Null where there is no web stop (the switch off, a friend's Universe, the gallery).
 */
export interface OverStop {
  /** Puts the sheet away if there is one, and says whether there was. */
  readonly close: () => boolean;
  /** The surface's way of putting its sheet away; null for none. */
  readonly set: (close: (() => boolean) | null) => void;
}

export function createOverStop(): OverStop {
  let closer: (() => boolean) | null = null;
  return {
    close: () => closer?.() === true,
    set: (next) => {
      closer = next;
    },
  };
}

export const OverStopContext = createContext<OverStop | null>(null);
