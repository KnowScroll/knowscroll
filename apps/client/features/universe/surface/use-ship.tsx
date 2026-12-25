/** Your ship in the chrome (Round 7.3): the handle the stage gets, the chip that calls it back and the sheet about it. */
import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SpaceChip } from '../space-chip';
import { lastLandedLabel } from '../universe-note';
import type { UniversePlace, UniverseMapSession, UniverseViewState } from '../universe-session';
import { OverStopContext } from '../voyage/over-stop';
import type { ShipHandle } from '../voyage/ship-handle';
import { ShipSheet } from '../voyage/ship-sheet';

export function useShip({
  own,
  simple,
  state,
}: {
  readonly own: boolean;
  readonly simple: boolean;
  readonly state: UniverseViewState;
}) {
  // The ship (Round 7.3): a tap opens its sheet, and a ship let go in empty sky is offered back by "Recentre". Your own
  // Universe only: a friend's map keeps no last place, so a sheet there could not say where you last landed.
  // The sheet is about where the ship last landed: it belongs to the view it was opened in, so a step to another place, a
  // card, a map or a search puts it away.
  const viewKey = `${String(state.focusId)}|${String(state.landed)}|${String(state.overlay)}|${String(state.selectedId)}`;
  const [shipSheetAt, setShipSheetAt] = useState<string | null>(null);
  const shipSheetOpen = shipSheetAt === viewKey;
  const [shipLoose, setShipLoose] = useState(false);
  const [recentreRun, setRecentreRun] = useState(0);
  const shipHandle = useMemo<ShipHandle | null>(
    () =>
      own && !simple
        ? {
            onTapped: () => setShipSheetAt((at) => (at === viewKey ? null : viewKey)),
            onLoose: setShipLoose,
            recentre: recentreRun,
          }
        : null,
    [own, simple, recentreRun, viewKey],
  );
  // A ship let go in empty sky is offered back: the ghost chip, shown only while it is loose.
  const recentreChip =
    shipHandle !== null && shipLoose ? (
      <SpaceChip
        testID="universe-recentre"
        glass
        label="Recentre"
        accessibilityLabel="Recentre the ship"
        onPress={() => setRecentreRun((run) => run + 1)}
      />
    ) : null;
  return { shipHandle, shipSheetOpen, setShipSheetAt, recentreChip };
}

type Ship = ReturnType<typeof useShip>;

/** "Your ship": where it last landed, when that place is still on the map, and the way back there. */
export function shipSheetOf({
  ship: { shipHandle, shipSheetOpen, setShipSheetAt },
  session,
  lastPlace,
  places,
  card,
  sheet,
  searching,
  awayCard,
  friendSheet,
  focusStage,
}: {
  readonly ship: Ship;
  readonly session: UniverseMapSession;
  readonly lastPlace: UniverseViewState['lastPlace'];
  readonly places: readonly UniversePlace[];
  /** Whatever else is up over the map: the ship's sheet waits for none of it to be. */
  readonly card: ReactNode;
  readonly sheet: ReactNode;
  readonly searching: boolean;
  readonly awayCard: ReactNode;
  readonly friendSheet: ReactNode;
  readonly focusStage: () => void;
}): ReactNode {
  const landedAt = lastLandedLabel(lastPlace, places);
  return shipHandle !== null && shipSheetOpen && !card && !sheet && !searching && awayCard === null && !friendSheet ? (
    <ShipSheet
      place={landedAt}
      onGoBack={() => {
        // Already at the place it last landed: there is nowhere to go, and the sheet only closes.
        session.focusLast();
        setShipSheetAt(null);
      }}
      onClose={() => {
        setShipSheetAt(null);
        // The keyboard goes back to the stage, where the ship is (and where `Y` opened the sheet).
        focusStage();
      }}
    />
  ) : null;
}

/** Back and Escape at the web stop put the ship's sheet away before they leave the stop (the screen asks, `voyage/over-stop.ts`). */
export function useShipSheetOverStop(
  shipSheet: ReactNode,
  setShipSheetAt: Ship['setShipSheetAt'],
  focusStage: () => void,
) {
  const overStop = useContext(OverStopContext);
  useEffect(() => {
    if (overStop === null) return;
    overStop.set(() => {
      if (shipSheet === null) return false;
      setShipSheetAt(null);
      focusStage();
      return true;
    });
    return () => overStop.set(null);
  });
}
