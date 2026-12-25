/**
 * One stop in or out, the same for a key, a mouse notch, a wheel's turn and a pinch: the web, the groups, a galaxy's heart
 * and past the rim included. How many stops a long gesture moves is `controller-moves.ts`.
 */
import type { FieldLean } from './controller-field';
import type { ControllerStage } from './controller-stage';
import { clusterToStepIn } from './groups/group-screen';
import { nameOfGroup, outwardOfGroup, superclusterOfGroup } from './groups/group-view';
import { climbOneStop, type GroupStop } from './ladder';
import type { Point } from './outer/friend-field';
import type { GroupsOnScreen } from './voyage-control';

/** The steps of one stage. `groupsTold` is where the groups' centres were last drawn. */
export function createSteps(stage: ControllerStage, field: FieldLean, groupsTold: () => GroupsOnScreen | null) {
  const { tell, galaxyAt } = stage;
  /** At the outer stop or the web stop: above the universe stop, where a pinch in or a notch in comes down, never to a star. */
  const atBeyond = () => {
    const state = stage.inputs.outer?.getState();
    return stage.inputs.view.kind === 'universe' && state !== undefined && (state.on || state.web);
  };

  /** The group the camera is at now (a supercluster or cluster stop), from the target; null at every other stop. */
  const groupAtStop = (): GroupStop | null => {
    const { stop, groupId } = stage.inputs.target;
    return (stop === 'supercluster' || stop === 'cluster') && groupId ? { level: stop, id: groupId } : null;
  };

  /**
   * One stop out: at the whole universe, a cluster goes to its supercluster and a supercluster to the web (#871); with no
   * groups, to the web where this screen has one and else past the rim; from the web past the rim; up the ladder anywhere
   * else. Returns whether it moved.
   */
  const stepOut = (): boolean => {
    const outer = stage.inputs.outer;
    // The heart of a galaxy is a stop of it: one step out is the galaxy.
    if (outer?.getState().heart === true) {
      outer.leaveHeart();
      tell('out of the heart');
      return true;
    }
    if (!outer || stage.inputs.view.kind !== 'universe')
      return climbOneStop(stage.inputs.session, stage.inputs.view, galaxyAt()?.galaxies ?? null);
    const at = outer.getState();
    if (at.on) {
      tell('beyond your universe · nothing is farther out');
      return false;
    }
    field.rest();
    const groups = stage.inputs.placeGroups ?? null;
    const here = groupAtStop();
    const above = groups === null || here === null ? null : outwardOfGroup(groups.index, here);
    if (groups !== null && above !== null) {
      outer.enterGroup(above);
      tell(`out to ${nameOfGroup(groups.index, above.id) ?? 'its supercluster'}`);
      return true;
    }
    if (at.webAllowed && !at.web) {
      outer.enterWeb();
      tell('out to your whole universe');
      return true;
    }
    outer.enter();
    tell('out past your universe');
    return true;
  };
  /**
   * One stop in: from the outer stop to the web (or, with none, your first stars), from the web to your first stars, never
   * to a star; anywhere else toward what is under a point. With groups (#871) the web goes in to the home supercluster
   * (never to a kept cluster), a supercluster to the cluster nearest `at` (the middle of the screen, or the pinch), and a
   * cluster to the star nearest it as the whole universe did. Returns whether it moved.
   */
  const stepIn = (towards: () => boolean, at: Point): boolean => {
    const groups = stage.inputs.placeGroups ?? null;
    if (!atBeyond()) {
      const cluster = clusterToStepIn(stage.inputs.target.stop, groupsTold(), at.x, at.y);
      if (groups !== null && cluster !== undefined) {
        stage.inputs.outer?.enterGroup(cluster);
        tell(`in to ${nameOfGroup(groups.index, cluster.id) ?? 'a cluster'}`);
        return true;
      }
      return towards();
    }
    const outer = stage.inputs.outer!;
    const state = outer.getState();
    if (state.web && groups !== null) {
      const home = superclusterOfGroup(groups.index, groups.inView);
      outer.enterGroup(home);
      tell(`in to ${nameOfGroup(groups.index, home.id) ?? 'your supercluster'}`);
      return true;
    }
    const toWeb = state.on && state.webAllowed;
    outer.down();
    tell(toWeb ? 'back to your whole universe' : 'back to your first stars');
    return true;
  };
  return { stepOut, stepIn };
}

export type Steps = ReturnType<typeof createSteps>;
