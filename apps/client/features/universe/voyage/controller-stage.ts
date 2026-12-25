/**
 * What the parts of the stage's controller (`voyage-controller.ts`) share: the driver's control, what the screen last
 * handed in, the named points the last frame drew, and how long its frames have run. Everything else that changes belongs
 * to one part.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { GalaxyAt } from './ladder';
import type { Point } from './outer/friend-field';
import type { VoyageControl } from './voyage-control';
import type { VoyageInputs } from './voyage-inputs';

/** The shared state, held by reference: a part reads it afresh each time, since any call to the screen may change it. */
export interface ControllerStage {
  readonly control: VoyageControl;
  /** What the screen handed in last. Only the controller's `sync` changes it. */
  readonly inputs: VoyageInputs;
  /** The named points the last frame put on screen. Only the controller's `setAnchors` changes them. */
  readonly anchors: readonly SpaceAnchor[];
  /** The time of all the frames drawn. Only the controller's frame changes it. */
  readonly seconds: number;
  /** Says what the fingers did ({@link VoyageInputs.onGesture}), when the line has changed. */
  readonly tell: (line: string) => void;
  /** Your galaxies and whether the person is at a black hole: what the ladder reads of them; null for a universe with none. */
  readonly galaxyAt: () => GalaxyAt | null;
  /** The middle of the screen. */
  readonly centre: () => Point;
  readonly atOuterStop: () => boolean;
  /** At the web stop: like the outer stop, a turn made here is not stored, but there is no field to move either. */
  readonly atWebStop: () => boolean;
  /** The moment a star becomes a galaxy is playing and has not reached the galaxy (`setGalaxyMoment`): the stage takes no touch or key of its own meanwhile. */
  readonly momentOn: () => boolean;
  /** A fall into a black hole runs (`setGalaxyFall`): the layer over the sky has the touch, and the keys are its own. */
  readonly fallOn: () => boolean;
}

/** The same state as `voyage-controller.ts` holds it, which alone changes these three. The parts take a `ControllerStage`. */
interface WritableStage extends ControllerStage {
  inputs: VoyageInputs;
  anchors: readonly SpaceAnchor[];
  seconds: number;
}

/** The shared state of a controller made with `first`, before any frame. */
export function createControllerStage(control: VoyageControl, first: VoyageInputs): WritableStage {
  /** The line last told through `onGesture`. */
  let gestureLine = '';
  const stage: WritableStage = {
    control,
    inputs: first,
    anchors: [],
    seconds: 0,
    tell: (line) => {
      if (line === gestureLine) return;
      gestureLine = line;
      stage.inputs.onGesture?.(line);
    },
    galaxyAt: () => {
      const galaxies = stage.inputs.placeGroups?.index.galaxies;
      return galaxies === undefined || galaxies.size === 0
        ? null
        : { galaxies, heart: stage.inputs.outer?.getState().heart === true };
    },
    centre: () => ({ x: stage.inputs.size.width / 2, y: stage.inputs.size.height / 2 }),
    atOuterStop: () => stage.inputs.view.kind === 'universe' && stage.inputs.outer?.getState().on === true,
    atWebStop: () => stage.inputs.view.kind === 'universe' && stage.inputs.outer?.getState().web === true,
    momentOn: () => control.galaxyMoment?.live() === true,
    fallOn: () => control.galaxyFall?.live() === true,
  };
  return stage;
}
