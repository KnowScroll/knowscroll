import type { OuterStopState } from '../outer/outer-stop';
import { backStepOf, hasBackStep } from './group-back';
import { indexGroups } from './group-view';

const groups = indexGroups({
  superclusters: [{ id: 'S', name: 'Sciences' }],
  clusters: [{ id: 'c1', name: 'Earth', superclusterId: 'S' }],
  stars: [{ systemId: 's1', clusterId: 'c1' }],
  galaxies: [],
})!;
const rest: OuterStopState = {
  on: false,
  web: false,
  listOpen: false,
  webAllowed: true,
  group: null,
  groupsOn: true,
  heart: false,
};
const cluster = { level: 'cluster', id: 'c1' } as const;
const supercluster = { level: 'supercluster', id: 'S' } as const;

describe('where Back goes at the whole universe', () => {
  it('closes the list of friends first, then comes down from the outer stop', () => {
    expect(backStepOf({ ...rest, on: true, listOpen: true }, groups, supercluster)).toEqual({ kind: 'closeList' });
    expect(backStepOf({ ...rest, on: true }, groups, supercluster)).toEqual({ kind: 'down' });
  });

  it('goes from a cluster to its supercluster, and from a supercluster to the web', () => {
    expect(backStepOf(rest, groups, cluster)).toEqual({ kind: 'group', group: supercluster });
    expect(backStepOf(rest, groups, supercluster)).toEqual({ kind: 'web' });
  });

  it('goes past the rim from a supercluster where there is no web stop', () => {
    expect(backStepOf({ ...rest, webAllowed: false }, groups, supercluster)).toEqual({ kind: 'outer' });
  });

  it('stops at the web of a grouped account, so Back never ends in a loop between the web and a supercluster', () => {
    const step = backStepOf({ ...rest, web: true }, groups, supercluster);
    expect(step).toEqual({ kind: 'none' });
    expect(hasBackStep(step)).toBe(false);
  });

  it('is as it was for an account with no groups, or a stage that does not draw them', () => {
    expect(backStepOf(rest, null, null)).toEqual({ kind: 'none' });
    expect(backStepOf({ ...rest, groupsOn: false }, groups, supercluster)).toEqual({ kind: 'none' });
    expect(backStepOf({ ...rest, web: true }, null, null)).toEqual({ kind: 'down' });
    expect(backStepOf({ ...rest, web: true, groupsOn: false }, groups, supercluster)).toEqual({ kind: 'down' });
  });

  it('lets the session’s own Back go first at a group stop (a story, a sheet, a card, a pick), and never at the outer stops', () => {
    expect(backStepOf(rest, groups, cluster, true)).toEqual({ kind: 'none' });
    expect(backStepOf(rest, groups, supercluster, true)).toEqual({ kind: 'none' });
    expect(backStepOf({ ...rest, on: true }, groups, supercluster, true)).toEqual({ kind: 'down' });
    expect(backStepOf({ ...rest, on: true, listOpen: true }, groups, supercluster, true)).toEqual({
      kind: 'closeList',
    });
    expect(backStepOf(rest, groups, supercluster, false)).toEqual({ kind: 'web' });
  });

  it('lets the session close what is open over the web before Back leaves it, with or without groups', () => {
    for (const [at, inView] of [
      [groups, supercluster],
      [null, null],
    ] as const) {
      const web = { ...rest, web: true };
      expect(backStepOf(web, at, inView, true)).toEqual({ kind: 'none' });
      expect(hasBackStep(backStepOf(web, at, inView, true))).toBe(false);
    }
    // With nothing open the web comes down as it did.
    expect(backStepOf({ ...rest, web: true }, null, null, false)).toEqual({ kind: 'down' });
  });

  it('terminates: following Back from a cluster reaches the web in two steps and stops there', () => {
    const first = backStepOf(rest, groups, cluster);
    expect(first).toEqual({ kind: 'group', group: supercluster });
    const second = backStepOf(rest, groups, supercluster);
    expect(second).toEqual({ kind: 'web' });
    // At the web (a supercluster is still the group in view) there is nothing more: no loop with the stop Back just left.
    expect(hasBackStep(backStepOf({ ...rest, web: true }, groups, supercluster))).toBe(false);
  });
});
