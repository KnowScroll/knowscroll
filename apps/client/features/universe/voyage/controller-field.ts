/**
 * The friends' field past the rim (the outer stop): how far a drag or the arrows have moved it, and the view's lean that
 * moves it with the ship, on the way in and out as well.
 */
import type { ControllerStage } from './controller-stage';
import type { Point } from './outer/friend-field';

/**
 * At the outer stop the ship's lean moves the field this many times as far as it moves the universe's own view, so a
 * ship dragged across the sky carries a long way over the friends (eased in from 1, so entering never jumps).
 */
const OUTER_LEAN_GAIN = 3;
/** The gain eases in over about 0.3 s (a rate of 10 a second reaches 95 per cent then). */
const OUTER_GAIN_RATE = 10;
/** Leaving the outer stop, the field's lean fades into the ship's own at this rate a second, so the flight in never jumps. */
const OUTER_LEAN_FADE_RATE = 6;
/** A lean this near the ship's own, in points, has faded. */
const OUTER_LEAN_FADED = 0.5;
const NO_PAN: Point = { x: 0, y: 0 };

/** The field of one stage. `notify` tells whoever draws it that it moved; `shipLean` is how far the ship leans the view now. */
export function createFieldLean(stage: ControllerStage, notify: () => void, shipLean: () => Point) {
  const { control } = stage;
  /** How far the field has been moved (a screen offset, points), and what the ship's lean multiplies by. */
  let fieldPan: Point = { x: 0, y: 0 };
  let leanGain = 1;
  /** The view's lean at the outer stop, kept while it fades into the ship's own after leaving it; null at rest. */
  let carriedLean: Point | null = null;
  const clampField = (pan: Point): Point => stage.inputs.clampOuterPan?.(pan) ?? pan;

  /**
   * The view's lean. At the outer stop the field is moved by moving the camera's aim, so the 3D universe and the layer
   * move together: the lean is the field's offset, taken the other way (a view that leans right shows everything
   * sliding left, `placeCamera`), less the ship's own lean times the gain, all held where the screen still shows
   * friends. Leaving, it fades into the ship's lean, so the flight in starts without a jump.
   */
  const leanOf = (shipLean: Point, dt: number): Point => {
    if (stage.inputs.target.stop === 'outer') {
      const ease = stage.inputs.reducedMotion ? 1 : 1 - Math.exp(-dt * OUTER_GAIN_RATE);
      leanGain += (OUTER_LEAN_GAIN - leanGain) * ease;
      carriedLean = outerLean(shipLean);
      return carriedLean;
    }
    leanGain = 1;
    if (carriedLean === null) return shipLean;
    const fade = stage.inputs.reducedMotion ? 1 : 1 - Math.exp(-dt * OUTER_LEAN_FADE_RATE);
    const next = {
      x: carriedLean.x + (shipLean.x - carriedLean.x) * fade,
      y: carriedLean.y + (shipLean.y - carriedLean.y) * fade,
    };
    carriedLean = Math.hypot(next.x - shipLean.x, next.y - shipLean.y) < OUTER_LEAN_FADED ? null : next;
    return carriedLean ?? shipLean;
  };
  const outerLean = (shipLean: Point): Point => {
    const field = clampField({ x: fieldPan.x - shipLean.x * leanGain, y: fieldPan.y - shipLean.y * leanGain });
    return { x: -field.x, y: -field.y };
  };
  /** Moves the field to `pan` (held where the screen still shows friends), and tells whoever draws it, with no frame between. */
  const moveField = (pan: Point) => {
    fieldPan = clampField(pan);
    control.lean = outerLean(shipLean());
    carriedLean = control.lean;
    notify();
  };
  return {
    leanOf,
    moveField,
    /** How far the field has been moved, wherever the camera is. */
    movedBy: () => fieldPan,
    /** The field starts from where it was drawn at rest. */
    rest: () => {
      fieldPan = NO_PAN;
    },
    /** See `VoyageController.fieldPan`. */
    fieldPan: () => (stage.inputs.target.stop === 'outer' ? fieldPan : NO_PAN),
  };
}

export type FieldLean = ReturnType<typeof createFieldLean>;
