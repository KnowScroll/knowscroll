import { createOuterStop, webStopOf } from './outer-stop';

describe('the outer stop flag', () => {
  it('starts away, enters and leaves, and says nothing when nothing changed', () => {
    const outer = createOuterStop();
    const heard = jest.fn();
    outer.subscribe(heard);
    expect(outer.getState()).toEqual({
      on: false,
      web: false,
      listOpen: false,
      webAllowed: false,
      group: null,
      groupsOn: false,
      heart: false,
    });
    outer.leave();
    outer.closeList();
    expect(heard).not.toHaveBeenCalled();
    outer.enter();
    outer.enter();
    expect(outer.getState()).toEqual({
      on: true,
      web: false,
      listOpen: false,
      webAllowed: false,
      group: null,
      groupsOn: false,
      heart: false,
    });
    expect(heard).toHaveBeenCalledTimes(1);
    outer.leave();
    expect(outer.getState().on).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('keeps the same state object until something changes', () => {
    const outer = createOuterStop();
    const first = outer.getState();
    outer.leave();
    expect(outer.getState()).toBe(first);
    outer.enter();
    const entered = outer.getState();
    outer.enter();
    expect(outer.getState()).toBe(entered);
  });

  it('opens the list only at the stop, and leaving closes it', () => {
    const outer = createOuterStop();
    outer.openList();
    expect(outer.getState().listOpen).toBe(false);
    outer.enter();
    outer.openList();
    expect(outer.getState()).toEqual({
      on: true,
      web: false,
      listOpen: true,
      webAllowed: false,
      group: null,
      groupsOn: false,
      heart: false,
    });
    outer.closeList();
    expect(outer.getState()).toEqual({
      on: true,
      web: false,
      listOpen: false,
      webAllowed: false,
      group: null,
      groupsOn: false,
      heart: false,
    });
    outer.openList();
    outer.leave();
    expect(outer.getState()).toEqual({
      on: false,
      web: false,
      listOpen: false,
      webAllowed: false,
      group: null,
      groupsOn: false,
      heart: false,
    });
    outer.enter();
    expect(outer.getState().listOpen).toBe(false);
  });

  it('stops telling a listener that unsubscribed', () => {
    const outer = createOuterStop();
    const heard = jest.fn();
    const stop = outer.subscribe(heard);
    stop();
    outer.enter();
    expect(heard).not.toHaveBeenCalled();
  });

  describe('the web stop between the universe and the outer stop', () => {
    it('is entered only where the stage says the web exists, and leaving keeps what the stage said', () => {
      const outer = createOuterStop();
      outer.enterWeb();
      expect(outer.getState().web).toBe(false);
      outer.allowWeb(true);
      outer.enterWeb();
      expect(outer.getState()).toEqual({
        on: false,
        web: true,
        listOpen: false,
        webAllowed: true,
        group: null,
        groupsOn: false,
        heart: false,
      });
      outer.leave();
      expect(outer.getState()).toEqual({
        on: false,
        web: false,
        listOpen: false,
        webAllowed: true,
        group: null,
        groupsOn: false,
        heart: false,
      });
    });

    it('is one stop below the outer stop, and the outer stop is never both', () => {
      const outer = createOuterStop();
      outer.allowWeb(true);
      outer.enterWeb();
      outer.enter();
      expect(outer.getState()).toMatchObject({ on: true, web: false });
      outer.openList();
      outer.down();
      expect(outer.getState()).toEqual({
        on: false,
        web: true,
        listOpen: false,
        webAllowed: true,
        group: null,
        groupsOn: false,
        heart: false,
      });
      outer.down();
      expect(outer.getState()).toEqual({
        on: false,
        web: false,
        listOpen: false,
        webAllowed: true,
        group: null,
        groupsOn: false,
        heart: false,
      });
      outer.down();
      expect(outer.getState().web).toBe(false);
    });

    it('comes down from the outer stop straight to the universe where there is no web stop', () => {
      const outer = createOuterStop();
      outer.enter();
      outer.down();
      expect(outer.getState()).toMatchObject({ on: false, web: false });
    });

    it('drops the web when the stage loses it, and says nothing when nothing changed', () => {
      const outer = createOuterStop();
      outer.allowWeb(true);
      outer.enterWeb();
      const heard = jest.fn();
      outer.subscribe(heard);
      outer.allowWeb(true);
      expect(heard).not.toHaveBeenCalled();
      outer.allowWeb(false);
      expect(outer.getState()).toEqual({
        on: false,
        web: false,
        listOpen: false,
        webAllowed: false,
        group: null,
        groupsOn: false,
        heart: false,
      });
      expect(heard).toHaveBeenCalledTimes(1);
    });
  });

  describe('the supercluster and cluster stops (#871)', () => {
    const supercluster = { level: 'supercluster', id: 'S' } as const;
    const cluster = { level: 'cluster', id: 'c1' } as const;

    it('enters a group from the web or the outer stop, leaving both and closing the list', () => {
      const outer = createOuterStop();
      outer.allowWeb(true);
      outer.enter();
      outer.openList();
      outer.enterGroup(supercluster);
      expect(outer.getState()).toMatchObject({ on: false, web: false, listOpen: false, group: supercluster });
      outer.enterWeb();
      outer.enterGroup(cluster);
      expect(outer.getState()).toMatchObject({ on: false, web: false, group: cluster });
    });

    it('keeps a group as the person goes to a star, moving no stop, and says nothing when it is the same one', () => {
      const outer = createOuterStop();
      outer.allowWeb(true);
      outer.enterWeb();
      const heard = jest.fn();
      outer.subscribe(heard);
      outer.keepGroup(cluster);
      expect(outer.getState()).toMatchObject({ web: true, group: cluster });
      outer.keepGroup({ ...cluster });
      expect(heard).toHaveBeenCalledTimes(1);
      outer.keepGroup(null);
      expect(outer.getState().group).toBeNull();
    });

    it('says whether the stage draws the group levels, and leaves the stop where it is', () => {
      const outer = createOuterStop();
      outer.enterGroup(cluster);
      outer.allowGroups(true);
      expect(outer.getState()).toMatchObject({ groupsOn: true, group: cluster });
      const heard = jest.fn();
      outer.subscribe(heard);
      outer.allowGroups(true);
      expect(heard).not.toHaveBeenCalled();
      outer.allowGroups(false);
      expect(outer.getState()).toMatchObject({ groupsOn: false, group: cluster });
    });
  });

  describe('the heart of a galaxy (#928)', () => {
    it('is entered and left, and any stop above clears it', () => {
      const outer = createOuterStop();
      expect(outer.getState().heart).toBe(false);
      outer.enterHeart();
      expect(outer.getState().heart).toBe(true);
      outer.leaveHeart();
      expect(outer.getState().heart).toBe(false);
      for (const move of [
        () => outer.enter(),
        () => {
          outer.allowWeb(true);
          outer.enterWeb();
        },
        () => outer.leave(),
        () => outer.enterGroup({ level: 'cluster', id: 'c' }),
      ]) {
        outer.enterHeart();
        move();
        expect(outer.getState().heart).toBe(false);
      }
    });

    it('tells a listener once for each change and not for a repeat', () => {
      const outer = createOuterStop();
      let told = 0;
      outer.subscribe(() => (told += 1));
      outer.enterHeart();
      outer.enterHeart();
      outer.leaveHeart();
      expect(told).toBe(2);
    });
  });
});

describe('the web stop and the outer stop', () => {
  it('has a web stop only where there is an outer stop to hold it, whatever the surface says', () => {
    const outer = createOuterStop();
    expect(webStopOf(outer, true)).toBe(true);
    expect(webStopOf(outer, false)).toBe(false);
    expect(webStopOf(null, true)).toBe(false);
    expect(webStopOf(null, false)).toBe(false);
  });
});
