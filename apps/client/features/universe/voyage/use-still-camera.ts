/**
 * The camera `SpaceView` is handed: a new one whenever a still frame has to be drawn again, as under reduced motion
 * there is no loop.
 */
import { useMemo, useSyncExternalStore } from 'react';
import type { SceneProps } from '../scene-parts';
import type { UniverseSpace } from '../space/space-model';
import { INITIAL_FRAME } from '../universe-camera';
import type { OuterStop } from './outer/outer-stop';
import type { OuterFriends } from './outer/use-outer-friends';
import type { StageRoom } from './stage-room';
import type { VoyagePlanet } from './voyage-control';
import type { VoyageController, VoyageInputs } from './voyage-controller';

/**
 * What only the controller moves, as a string, to change the still frame's `redraw` under reduced motion, where there is
 * no loop to draw it: the field's pan, and how many times the ship was moved by a hand or a key, let go or called home
 * (the controller moves the ship in a frame, and a still frame is drawn only when something asks). Empty with motion, so
 * a drag never re-renders the stage while the loop is drawing it anyway.
 */
function useStillKey(controller: VoyageController, reducedMotion: boolean): string {
  return useSyncExternalStore(controller.subscribe, () => {
    if (!reducedMotion) return '';
    const pan = controller.fieldPan();
    return `${String(pan.x)},${String(pan.y)}|${String(controller.stillRedraws())}`;
  });
}

/** The camera for this render, the same object while nothing a still frame shows has changed. */
export function useStillCamera({
  controller,
  state,
  inputs,
  space,
  systemId,
  planet,
  outer,
  friends,
  outerFriends,
  room,
  webAllowed,
}: {
  readonly controller: VoyageController;
  readonly state: SceneProps['state'];
  readonly inputs: VoyageInputs;
  readonly space: UniverseSpace;
  readonly systemId: string | null;
  readonly planet: VoyagePlanet | null;
  readonly outer: OuterStop | null;
  readonly friends: OuterFriends['friends'] | undefined;
  readonly outerFriends: OuterFriends | undefined;
  readonly room: StageRoom | null;
  readonly webAllowed: boolean;
}) {
  // A new camera object makes `SpaceView` draw again: under reduced motion there is no loop, so every change of where
  // you are, of what you turned or of the planet's world must be one. `redraw` only changes the camera's identity when
  // any of those does; the driver does not read it.
  // The pennants are not in the planet's key (they do not repaint its texture) but a still frame must show a new one.
  const pennantsDrawn = planet?.landmarks.map((landmark) => `${landmark.key}:${landmark.tier}`).join(',') ?? '';
  // Past the rim it also changes with the field's pan and with the friends' count, for the same reason; and with each move
  // of the hand on the ship, each press of a ship key and each call home, which only the controller sees.
  const stillKey = useStillKey(controller, state.reducedMotion);
  const friendsKey = outer === null ? '' : `${String(friends?.length ?? 0)}:${outerFriends?.status ?? ''}`;
  // Under reduced motion the short phone's globe band, measured after a stop's still frame, needs a frame of its own.
  const roomKey =
    state.reducedMotion && room?.globeRoom ? `${String(room.globeRoom.top)},${String(room.globeRoom.bottom)}` : '';
  const redraw = `${roomKey}|${inputs.target.stop}|${inputs.target.groupId ?? ''}|${inputs.target.planetId ?? ''}|${inputs.target.regionId ?? ''}|${planet?.key ?? ''}|${pennantsDrawn}|${String(inputs.turn.x)},${String(inputs.turn.y)}|${stillKey}|${friendsKey}|${webAllowed ? 'web' : ''}`;
  const camera = useMemo(
    () => ({
      focus: (systemId === null ? undefined : space.systemFocus(systemId)) ?? space.universeFocus,
      frame: INITIAL_FRAME,
      redraw,
    }),
    [systemId, space, redraw],
  );
  return camera;
}
