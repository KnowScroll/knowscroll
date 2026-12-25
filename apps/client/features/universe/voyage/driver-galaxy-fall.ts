/**
 * The fall into a black hole (#983) as it holds the camera: when it does, how far it has turned the galaxy, and whether it
 * covers the frame or wants a copy of it.
 */
import type * as THREE from 'three';
import type { GalaxyChains } from './voyage-chains';
import type { FallHold, VoyageControl } from './voyage-control';

export function createDriverGalaxyFall(control: VoyageControl, galaxiesOf: () => GalaxyChains | undefined) {
  /** How far falls into black holes have turned each galaxy (`FallHold.turn`, kept after the fall), by system id. */
  const turnedByFalls = new Map<string, number>();
  /**
   * `fallHeld`: the last frame's camera was the fall's, so when it lets go with the target unchanged (Back, before the plunge) the
   * camera flies back to the stop from where it was. `fallBase`: how far the galaxy had been turned by earlier falls when this one
   * began; what a fall turns it by is kept in `turnedByFalls`, so nothing jumps back.
   */
  let fallHeld = false;
  let fallBase = 0;
  /** This frame's fall covers the galaxy (it is not drawn), and wants the frame it draws to smear. */
  let fallCovered = false;
  let fallSnapshot = false;
  /**
   * What the fall holds at scene time `t`: only where the camera rests at the heart of the galaxy the run is for (never in a flight,
   * never under reduced motion, which has no fall camera: the field that covers the galaxy is one still frame). Null otherwise.
   */
  const fallNow = (t: number, flying: boolean): FallHold | null => {
    const run = control.galaxyFall ?? null;
    const at = control.target;
    if (
      run === null ||
      flying ||
      control.reducedMotion ||
      at.stop !== 'galaxy' ||
      at.heart !== true ||
      at.systemId !== run.systemId ||
      galaxiesOf()?.has(run.systemId) !== true
    )
      return null;
    return run.at(t);
  };
  return {
    /** How far each galaxy has been turned: the same map, changed in place. */
    turned: turnedByFalls as ReadonlyMap<string, number>,
    /** The fall held the camera in the last frame (before `now`), or holds it in this one (after). */
    held: () => fallHeld,
    /** This frame's hold; null for none. */
    now(t: number, flying: boolean): FallHold | null {
      const hold = fallNow(t, flying);
      fallHeld = hold !== null;
      fallCovered = hold?.covered === true;
      fallSnapshot = hold?.snapshot === true;
      return hold;
    },
    /** Turns the galaxy as far as the fall says, from where it stood when the fall began (`first`: in this frame). */
    turn(id: string, hold: FallHold, first: boolean) {
      if (first) fallBase = turnedByFalls.get(id) ?? 0;
      turnedByFalls.set(id, fallBase + hold.turn);
    },
    covered: () => fallCovered,
    /**
     * The frame the galaxy was just drawn in, for the fall's smear: copied in this very task, before the browser shows it,
     * so the canvas needs no drawing buffer kept (which would slow every frame of the Universe).
     */
    copyFrame(renderer: THREE.WebGLRenderer) {
      if (fallSnapshot && typeof HTMLCanvasElement !== 'undefined' && renderer.domElement instanceof HTMLCanvasElement)
        control.galaxyFall?.snapshot(renderer.domElement);
    },
  };
}
