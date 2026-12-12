/**
 * The light a place takes while a finger (or a mouse, or the keyboard) is on its name button, so a person sees which
 * place they are about to go to before they let go (#999). Pure and three-free: the stage says which place is touched
 * (`VoyageControl.lit`), the driver eases a share for it from frame to frame with {@link stepLights} and hands each share
 * to the scene (`BuiltSpace.light`), which brightens that star's glow or that planet's halo. Never a ring, never a
 * wireframe, and never a bend of the body: a soft glow only. Under reduced motion the share is 0 or 1 at once, a still
 * state.
 */

/** How fast a share follows what is wanted, per second: a press is felt in about a tenth of a second. */
export const LIGHT_RATE = 14;
/** A share this small, with the place no longer touched, is dropped. */
const LIGHT_GONE = 0.01;

/** The shares of light each place has now, by id. Only places that have any are held. */
export type Lights = Map<string, number>;

/**
 * Moves every share toward what is wanted: 1 for `wanted`, 0 for the rest. Changes `lights` in place, and says which
 * places lost the last of theirs this frame, so the scene can be told they are dark (a share the scene was last given
 * is otherwise kept).
 */
export function stepLights(lights: Lights, wanted: string | null, dt: number, reducedMotion: boolean): string[] {
  if (wanted !== null && !lights.has(wanted)) lights.set(wanted, 0);
  const dropped: string[] = [];
  for (const [id, from] of lights) {
    const to = id === wanted ? 1 : 0;
    const next = reducedMotion ? to : from + (to - from) * Math.min(1, dt * LIGHT_RATE);
    if (to === 0 && next < LIGHT_GONE) {
      lights.delete(id);
      dropped.push(id);
    } else lights.set(id, next);
  }
  return dropped;
}
