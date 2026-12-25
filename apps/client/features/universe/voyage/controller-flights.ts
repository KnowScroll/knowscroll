/**
 * What the screen is told of a flight: the place a ship is being drawn into before it starts, when it starts and lands, and
 * how long it took.
 */
import type { ControllerStage } from './controller-stage';
import { createFlightLegs } from './flight-legs';
import type { VoyageTarget } from './ladder';
import type { VoyageFrame } from './voyage-control';

/** After a ship stops falling the screen keeps the name of where it was going this long, for the flight to start and take it over. */
const CAUGHT_KEPT_SECONDS = 0.8;

/** The flights of one stage that opened at `first`. */
export function createFlightReports(stage: ControllerStage, first: VoyageTarget) {
  const { control } = stage;
  const legs = createFlightLegs(first);
  /** The screen was last told a flight is under way (`VoyageInputs.onFlying`). */
  let flying = false;
  /** The last frame was in a fall into the stop. */
  let fell = false;
  /** The name the screen was last told a ship is being drawn into (`VoyageInputs.onCaught`), and when. */
  let caughtTold: string | null = null;
  let caughtAt = 0;
  /**
   * Tells the screen where the ship is being drawn in: at once when it starts, and the end of the fall only a moment after
   * it, which is the flight starting (the screen puts the name away then) or the fall having come to nothing.
   */
  const tellCaught = (name: string | null) => {
    if (name === null) {
      if (caughtTold === null || stage.seconds - caughtAt < CAUGHT_KEPT_SECONDS) return;
    } else if (name === caughtTold) {
      caughtAt = stage.seconds;
      return;
    } else caughtAt = stage.seconds;
    caughtTold = name;
    stage.inputs.onCaught?.(name);
  };
  return {
    tellCaught,
    /** Whether the screen was last told a flight is under way. */
    flying: () => flying,
    /** The person asked to go to `target`. */
    asked: (target: VoyageTarget) => legs.asked(target, performance.now()),
    frame(frame: VoyageFrame) {
      // A fall into the stop (a friend's Universe after the crossing film) is timed as a flight of its own, and the
      // screen says nothing of it: the film has just said where you are going.
      const falling = frame.falling === true;
      if (falling && !fell) legs.asked(control.target, performance.now(), 'fall');
      fell = falling;
      const said = frame.flying && !falling;
      if (said !== flying) {
        flying = said;
        // A flight takes the line over from the fall: a second fall into the same place must be told again.
        if (flying) caughtTold = null;
        stage.inputs.onFlying?.(flying);
      }
      const landed = legs.frame(frame.flying, frame.programs, performance.now());
      if (landed !== null) stage.inputs.onFlight?.(landed);
    },
  };
}

export type FlightReports = ReturnType<typeof createFlightReports>;
