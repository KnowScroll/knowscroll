/**
 * The moment of promotion (#984): when it plays, on its own clock, and which galaxy is drawn with the star it was while it
 * does.
 */
import type { MomentState } from './galaxy/galaxy-moment';
import type { GalaxyChains } from './voyage-chains';
import type { GalaxyMomentRun, VoyageControl } from './voyage-control';

export type DriverGalaxyMoment = ReturnType<typeof createDriverGalaxyMoment>;

export function createDriverGalaxyMoment(control: VoyageControl, galaxiesOf: () => GalaxyChains | undefined) {
  /** The run the driver is playing and when (scene seconds) it drew its first frame, and the run that has told it is done. */
  let momentRun: GalaxyMomentRun | null = null;
  let momentStartedAt = 0;
  let momentFinished: GalaxyMomentRun | null = null;
  /** Whether this frame is the moment's first or a cut; set by `now`. */
  let momentCut = false;
  return {
    /**
     * The moment of promotion of the galaxy the camera rests at, for the scene time `t`: its state, or null while it does not
     * play (nothing is set, the camera is not resting at that galaxy's stop, a flight is under way, reduced motion, or it and
     * its caption are over). It plays only at rest at the galaxy's own stop, never at its heart; the stage never moves the
     * camera for it. The moment's own clock starts at the first frame it is drawn.
     */
    now(t: number, flying: boolean): MomentState | null {
      const run = control.galaxyMoment ?? null;
      const at = control.target;
      momentCut = false;
      if (
        run === null ||
        flying ||
        control.reducedMotion ||
        at.stop !== 'galaxy' ||
        at.heart === true ||
        at.systemId !== run.systemId ||
        galaxiesOf()?.has(run.systemId) !== true
      )
        return null;
      if (momentRun !== run) {
        momentRun = run;
        momentStartedAt = t;
        momentCut = true;
      }
      const state = run.at(t - momentStartedAt);
      if (run.cut()) momentCut = true;
      if (state === undefined) return null;
      if (state.done) momentFinished = run;
      return state;
    },
    /** The camera moved in one step this frame (the moment's first, or a skip). */
    cut: () => momentCut,
    /** The star the galaxy was is built while its moment plays, and freed once it is over (or the run is taken away). */
    former: (): string | null =>
      momentRun !== null && momentRun === control.galaxyMoment && momentFinished !== momentRun
        ? momentRun.systemId
        : null,
    /** The moment as the galaxy layer draws it, for what `now` said of this frame. */
    drawn: (forming: MomentState | null) =>
      forming === null || momentRun === null ? null : { systemId: momentRun.systemId, state: forming },
  };
}
