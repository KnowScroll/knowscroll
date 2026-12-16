import { createFallDoor } from './voyage/galaxy/galaxy-fall-door';
import { backWithOuter } from './back-with-outer';
import { createOuterStop } from './voyage/outer/outer-stop';
import { createOverStop } from './voyage/over-stop';
import type { UniverseViewSession } from './universe-session';

/** A session that records what Back and Escape asked of it; the galaxy `g` is in focus. */
function sessionOf() {
  const calls: string[] = [];
  const session = {
    getState: () => ({ focusId: 'g', overlay: null, selectedId: null }),
    formation: { getState: () => ({ fact: undefined }) },
    canBack: () => true,
    back: () => {
      calls.push('session back');
      return true;
    },
    escape: () => {
      calls.push('session escape');
      return true;
    },
    up: () => {
      calls.push('session up');
      return true;
    },
    subscribe: () => () => undefined,
  } as unknown as UniverseViewSession;
  return { session, calls };
}

function backAt(options: { heart: boolean }) {
  const { session, calls } = sessionOf();
  const outer = createOuterStop();
  outer.allowWeb(true);
  outer.allowGroups(true);
  if (options.heart) outer.enterHeart();
  const overStop = createOverStop();
  const momentStop = createOverStop();
  const fallDoor = createFallDoor();
  const back = backWithOuter(session, outer, () => null, overStop, new Set(['g']), momentStop, fallDoor);
  return { back, calls, outer, momentStop, overStop, fallDoor };
}

describe('Back and Escape while the moment a star becomes a galaxy plays', () => {
  it('skip it first, before anything else of the screen is asked, on Back and on Escape', () => {
    const skipped: string[] = [];
    for (const key of ['back', 'escape'] as const) {
      const { back, calls, outer, momentStop } = backAt({ heart: true });
      momentStop.set(() => {
        skipped.push(key);
        return true;
      });
      expect(back[key]()).toBe(true);
      // The heart's flag is still up and the session was asked nothing: the moment took the press.
      expect(outer.getState().heart).toBe(true);
      expect(calls).toEqual([]);
    }
    expect(skipped).toEqual(['back', 'escape']);
  });

  it('go on as ever once there is nothing to skip: the heart is left first, then the session’s own', () => {
    const { back, calls, outer, momentStop } = backAt({ heart: true });
    momentStop.set(() => false);
    expect(back.escape()).toBe(true);
    expect(outer.getState().heart).toBe(false);
    expect(calls).toEqual([]);
    expect(back.back()).toBe(true);
    expect(calls).toEqual(['session back']);
  });

  it('take the press once: a second one, with the moment ended, is the screen’s', () => {
    const { back, calls, momentStop } = backAt({ heart: false });
    let live = true;
    momentStop.set(() => {
      const was = live;
      live = false;
      return was;
    });
    expect(back.back()).toBe(true);
    expect(calls).toEqual([]);
    expect(back.back()).toBe(true);
    expect(calls).toEqual(['session back']);
  });
});

describe('Back and Escape while the fall into the black hole runs', () => {
  it('go to the fall first, with the heart still the place, and leave the session and the heart alone', () => {
    const asked: string[] = [];
    for (const key of ['back', 'escape'] as const) {
      const { back, calls, outer, fallDoor } = backAt({ heart: true });
      fallDoor.answer({
        begin: () => undefined,
        back: () => {
          asked.push(key);
          return true;
        },
      });
      expect(back[key]()).toBe(true);
      expect(outer.getState().heart).toBe(true);
      expect(calls).toEqual([]);
    }
    expect(asked).toEqual(['back', 'escape']);
  });

  it('ask the moment first, so the two never both take one press', () => {
    const { back, momentStop, fallDoor } = backAt({ heart: true });
    const order: string[] = [];
    momentStop.set(() => {
      order.push('moment');
      return true;
    });
    fallDoor.answer({ begin: () => undefined, back: () => (order.push('fall'), true) });
    back.back();
    expect(order).toEqual(['moment']);
  });

  it('are the screen’s own once the fall has nothing to take: the heart is left first', () => {
    const { back, outer, fallDoor } = backAt({ heart: true });
    fallDoor.answer({ begin: () => undefined, back: () => false });
    expect(back.back()).toBe(true);
    expect(outer.getState().heart).toBe(false);
  });
});
