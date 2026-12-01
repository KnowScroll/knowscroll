import { createOuterStop } from './outer-stop';

describe('the outer stop flag', () => {
  it('starts away, enters and leaves, and says nothing when nothing changed', () => {
    const outer = createOuterStop();
    const heard = jest.fn();
    outer.subscribe(heard);
    expect(outer.getState()).toEqual({ on: false, web: false, listOpen: false, webAllowed: false });
    outer.leave();
    outer.closeList();
    expect(heard).not.toHaveBeenCalled();
    outer.enter();
    outer.enter();
    expect(outer.getState()).toEqual({ on: true, web: false, listOpen: false, webAllowed: false });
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
    expect(outer.getState()).toEqual({ on: true, web: false, listOpen: true, webAllowed: false });
    outer.closeList();
    expect(outer.getState()).toEqual({ on: true, web: false, listOpen: false, webAllowed: false });
    outer.openList();
    outer.leave();
    expect(outer.getState()).toEqual({ on: false, web: false, listOpen: false, webAllowed: false });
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
      expect(outer.getState()).toEqual({ on: false, web: true, listOpen: false, webAllowed: true });
      outer.leave();
      expect(outer.getState()).toEqual({ on: false, web: false, listOpen: false, webAllowed: true });
    });

    it('is one stop below the outer stop, and the outer stop is never both', () => {
      const outer = createOuterStop();
      outer.allowWeb(true);
      outer.enterWeb();
      outer.enter();
      expect(outer.getState()).toMatchObject({ on: true, web: false });
      outer.openList();
      outer.down();
      expect(outer.getState()).toEqual({ on: false, web: true, listOpen: false, webAllowed: true });
      outer.down();
      expect(outer.getState()).toEqual({ on: false, web: false, listOpen: false, webAllowed: true });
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
      expect(outer.getState()).toEqual({ on: false, web: false, listOpen: false, webAllowed: false });
      expect(heard).toHaveBeenCalledTimes(1);
    });
  });
});
