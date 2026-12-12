import {
  atHeart,
  climbOneStop,
  climbsToGlobe,
  escapeOneStop,
  STOPS,
  stopOf,
  targetKey,
  targetOf,
  type GalaxyAt,
  type GroupStop,
} from './ladder';

const descriptor = { objectId: 'p' } as never;

describe('the stop of a view', () => {
  it('reads the stop from the stored camera as it always was', () => {
    expect(stopOf({ kind: 'universe' })).toBe('universe');
    expect(stopOf({ kind: 'system', system: descriptor })).toBe('star');
    expect(stopOf({ kind: 'planet', planet: descriptor, landed: false })).toBe('planet');
    expect(stopOf({ kind: 'planet', planet: descriptor, landed: true })).toBe('ground');
  });
});

describe('the outer stop', () => {
  it('is a row of the ladder that names nothing, held a little above the middle', () => {
    expect(STOPS.outer).toEqual({ heldAt: 0.486, names: [], written: [] });
  });

  it('is the whole universe seen from farther: only a universe view with the flag set is at it', () => {
    expect(stopOf({ kind: 'universe' }, true)).toBe('outer');
    expect(stopOf({ kind: 'universe' }, false)).toBe('universe');
    expect(stopOf({ kind: 'universe' })).toBe('universe');
    expect(targetOf({ kind: 'universe' }, true)).toEqual({
      stop: 'outer',
      systemId: null,
      planetId: null,
      regionId: null,
    });
    expect(targetOf({ kind: 'universe' })).toEqual({
      stop: 'universe',
      systemId: null,
      planetId: null,
      regionId: null,
    });
  });

  it('is never the stop of a place: a flag left set does not move a star, a planet or the ground', () => {
    const views = [
      { kind: 'system', system: descriptor },
      { kind: 'planet', planet: descriptor, landed: false },
      { kind: 'planet', planet: descriptor, landed: true },
    ] as const;
    for (const view of views) {
      expect(stopOf(view, true)).toBe(stopOf(view));
      expect(targetOf(view, true)).toEqual(targetOf(view));
    }
  });

  it('has a key of its own, so the driver starts a flight between the universe and it', () => {
    expect(targetKey(targetOf({ kind: 'universe' }, true))).toBe('outer|||');
    expect(targetKey(targetOf({ kind: 'universe' }, true))).not.toBe(targetKey(targetOf({ kind: 'universe' })));
  });
});

describe('the web stop', () => {
  it('is a row of the ladder between the outer stop and the universe that names nothing, held where the universe is', () => {
    expect(STOPS.web).toEqual({ heldAt: STOPS.universe.heldAt, names: [], written: [] });
  });

  it('is the whole universe seen as the web: only a universe view with the flag set is at it, and the outer stop wins', () => {
    expect(stopOf({ kind: 'universe' }, false, true)).toBe('web');
    expect(stopOf({ kind: 'universe' }, true, true)).toBe('outer');
    expect(stopOf({ kind: 'universe' }, false, false)).toBe('universe');
    expect(targetOf({ kind: 'universe' }, false, true)).toEqual({
      stop: 'web',
      systemId: null,
      planetId: null,
      regionId: null,
    });
  });

  it('is never the stop of a place: a flag left set does not move a star, a planet or the ground', () => {
    const views = [
      { kind: 'system', system: descriptor },
      { kind: 'planet', planet: descriptor, landed: false },
      { kind: 'planet', planet: descriptor, landed: true },
    ] as const;
    for (const view of views) {
      expect(stopOf(view, false, true)).toBe(stopOf(view));
      expect(targetOf(view, false, true)).toEqual(targetOf(view));
    }
  });

  it('has a key of its own, so the driver starts a flight between it and your stars, and between it and the outer stop', () => {
    const key = (outer: boolean, web: boolean) => targetKey(targetOf({ kind: 'universe' }, outer, web));
    expect(key(false, true)).toBe('web|||');
    expect(new Set([key(false, false), key(false, true), key(true, false)]).size).toBe(3);
  });
});

describe('the supercluster and cluster stops (#871)', () => {
  const supercluster = { level: 'supercluster', id: 'S' } as const;
  const cluster = { level: 'cluster', id: 'c1' } as const;

  it('are rows of the ladder: the supercluster names only forming dust, the cluster names its stars as the universe did', () => {
    expect(STOPS.supercluster).toEqual({ heldAt: STOPS.universe.heldAt, names: ['dust'], written: [] });
    // A cluster names as the whole universe does, and writes every star's name however small its sun (owner, 2 December).
    expect(STOPS.cluster).toEqual({ ...STOPS.universe, smallStarsNamed: true });
    expect(STOPS.universe.smallStarsNamed).toBeUndefined();
  });

  it('are the whole universe seen at a group: only a universe view with a group is at one, and the outer stops win', () => {
    expect(stopOf({ kind: 'universe' }, false, false, supercluster)).toBe('supercluster');
    expect(stopOf({ kind: 'universe' }, false, false, cluster)).toBe('cluster');
    expect(stopOf({ kind: 'universe' }, false, true, cluster)).toBe('web');
    expect(stopOf({ kind: 'universe' }, true, false, cluster)).toBe('outer');
    expect(stopOf({ kind: 'universe' }, false, false, null)).toBe('universe');
  });

  it('carry the group in the target, and are never the stop of a place: a kept group does not move a star or a planet', () => {
    expect(targetOf({ kind: 'universe' }, false, false, cluster)).toEqual({
      stop: 'cluster',
      groupId: 'c1',
      systemId: null,
      planetId: null,
      regionId: null,
    });
    for (const view of [
      { kind: 'system', system: descriptor },
      { kind: 'planet', planet: descriptor, landed: false },
    ] as const)
      expect(targetOf(view, false, false, cluster)).toEqual(targetOf(view));
    // At the web and past it the target has no group.
    expect(targetOf({ kind: 'universe' }, false, true, cluster)).not.toHaveProperty('groupId');
  });

  it('have a key per group, so a flight starts between two clusters and between a cluster and its supercluster', () => {
    const key = (group: GroupStop | null) => targetKey(targetOf({ kind: 'universe' }, false, false, group));
    expect(key(cluster)).toBe('cluster||||c1');
    expect(new Set([key(cluster), key({ level: 'cluster', id: 'c2' }), key(supercluster), key(null)]).size).toBe(4);
  });
});

describe('the key of a target', () => {
  it('is the four parts joined by bars, with a missing part empty', () => {
    expect(targetKey({ stop: 'universe', systemId: null, planetId: null, regionId: null })).toBe('universe|||');
    expect(targetKey({ stop: 'ground', systemId: 's', planetId: 'p', regionId: 'r' })).toBe('ground|s|p|r');
  });

  it('differs for two places that differ in any one part', () => {
    const base = { stop: 'ground', systemId: 's', planetId: 'p', regionId: 'r' } as const;
    const keys = [
      targetKey(base),
      targetKey({ ...base, stop: 'planet' }),
      targetKey({ ...base, systemId: 't' }),
      targetKey({ ...base, planetId: 'q' }),
      targetKey({ ...base, regionId: null }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('climbing from the ground', () => {
  it('goes to the planet’s globe first only on the ground of a whole planet', () => {
    expect(climbsToGlobe({ kind: 'planet', planet: descriptor, landed: true })).toBe(true);
    expect(climbsToGlobe({ kind: 'planet', planet: descriptor, landed: false })).toBe(false);
    expect(climbsToGlobe({ kind: 'planet', planet: descriptor, landed: true, selectedRegion: descriptor })).toBe(false);
    expect(climbsToGlobe({ kind: 'system', system: descriptor })).toBe(false);
    expect(climbsToGlobe({ kind: 'universe' })).toBe(false);
  });
});

describe('Escape', () => {
  /** A session on a planet's ground (or as `over` says), recording what Escape asked of it. */
  function sessionAt(
    over: {
      focusId?: string;
      landed?: boolean;
      overlay?: string | null;
      selectedId?: string | null;
      story?: boolean;
    } = {},
  ) {
    const calls: string[] = [];
    const session = {
      getState: () => ({
        focusId: over.focusId ?? 'planet',
        landed: over.landed ?? true,
        overlay: over.overlay ?? null,
        selectedId: over.selectedId ?? null,
      }),
      formation: { getState: () => ({ fact: over.story === true ? { id: 'story' } : undefined }) },
      places: () => [
        { id: 'planet', kind: 'planet' },
        { id: 'region', kind: 'region' },
      ],
      focus: (id: string) => {
        calls.push(`focus ${id}`);
        return true;
      },
      escape: () => {
        calls.push('escape');
        return true;
      },
    } as unknown as Parameters<typeof escapeOneStop>[0];
    return { session, calls };
  }

  it('climbs from the ground to its planet’s globe when nothing is open', () => {
    const { session, calls } = sessionAt();
    expect(escapeOneStop(session)).toBe(true);
    expect(calls).toEqual(['focus planet']);
  });

  it('leaves everything else to the Universe’s own Escape', () => {
    for (const over of [
      { story: true },
      { overlay: 'search' },
      { selectedId: 'planet' },
      { focusId: 'region' },
      { landed: false },
    ]) {
      const { session, calls } = sessionAt(over);
      escapeOneStop(session);
      expect(calls).toEqual(['escape']);
    }
  });
});

describe('a galaxy (#928)', () => {
  const galaxy = { objectId: 'g' } as never;
  const topic = { objectId: 't', parentId: 'g' } as never;
  const facet = { objectId: 'f', parentId: 't' } as never;
  const ordinary = { objectId: 'o', parentId: 'plain' } as never;
  const at: GalaxyAt = { galaxies: new Set(['g']), heart: false };

  it('is the stop of the view of a system the groups read names, and a topic of it is one of its stars', () => {
    expect(stopOf({ kind: 'system', system: galaxy }, false, false, null, at)).toBe('galaxy');
    expect(stopOf({ kind: 'planet', planet: topic, landed: false }, false, false, null, at)).toBe('star');
    // A topic has no ground: landed, it is still the star; a facet of it is the star's planet.
    expect(stopOf({ kind: 'planet', planet: topic, landed: true }, false, false, null, at)).toBe('star');
    expect(stopOf({ kind: 'planet', planet: topic, landed: true, selectedRegion: facet }, false, false, null, at)).toBe(
      'planet',
    );
  });

  it('is reached only by a system, a topic or a facet of a galaxy: everything else is as it was', () => {
    const none: GalaxyAt = { galaxies: new Set(), heart: false };
    for (const galaxyAt of [null, none, { galaxies: new Set(['other']), heart: true }]) {
      expect(stopOf({ kind: 'system', system: galaxy }, false, false, null, galaxyAt)).toBe('star');
      expect(stopOf({ kind: 'planet', planet: topic, landed: false }, false, false, null, galaxyAt)).toBe('planet');
      expect(stopOf({ kind: 'planet', planet: topic, landed: true }, false, false, null, galaxyAt)).toBe('ground');
      expect(targetOf({ kind: 'system', system: galaxy }, false, false, null, galaxyAt)).toEqual(
        targetOf({ kind: 'system', system: galaxy }),
      );
    }
    expect(stopOf({ kind: 'planet', planet: ordinary, landed: true }, false, false, null, at)).toBe('ground');
    expect(stopOf({ kind: 'universe' }, false, false, null, at)).toBe('universe');
    expect(targetOf({ kind: 'universe' }, false, false, null, at)).toEqual(targetOf({ kind: 'universe' }));
  });

  it('names the system, topic and facet in its target, with the heart as a flag only at the galaxy', () => {
    expect(targetOf({ kind: 'system', system: galaxy }, false, false, null, at)).toEqual({
      stop: 'galaxy',
      systemId: 'g',
      planetId: null,
      regionId: null,
    });
    expect(targetOf({ kind: 'system', system: galaxy }, false, false, null, { ...at, heart: true })).toEqual({
      stop: 'galaxy',
      heart: true,
      systemId: 'g',
      planetId: null,
      regionId: null,
    });
    expect(
      targetOf({ kind: 'planet', planet: topic, landed: false }, false, false, null, { ...at, heart: true }),
    ).toEqual({
      stop: 'star',
      systemId: 'g',
      planetId: 't',
      regionId: null,
    });
    expect(
      targetOf({ kind: 'planet', planet: topic, landed: true, selectedRegion: facet }, false, false, null, at),
    ).toEqual({ stop: 'planet', systemId: 'g', planetId: 't', regionId: 'f' });
  });

  it('has a key at the heart that differs from the galaxy’s, so the camera flies between them', () => {
    const whole = targetOf({ kind: 'system', system: galaxy }, false, false, null, at);
    const heart = targetOf({ kind: 'system', system: galaxy }, false, false, null, { ...at, heart: true });
    expect(targetKey(heart)).not.toBe(targetKey(whole));
    expect(targetKey(whole)).toBe('galaxy|g||');
  });

  it('names the stars at the galaxy and the planets at a star, as the stop rows say', () => {
    expect(STOPS.galaxy.names).toContain('system');
    expect(STOPS.star.names).toContain('planet');
  });

  it('has no globe to climb to for a topic: one step up is the galaxy, as Escape also goes', () => {
    const view = { kind: 'planet', planet: topic, landed: true } as const;
    expect(climbsToGlobe(view)).toBe(true);
    expect(climbsToGlobe(view, new Set(['g']))).toBe(false);
    const calls: string[] = [];
    const session = {
      focus: (id: string) => calls.push(`focus ${id}`) > 0,
      up: () => calls.push('up') > 0,
    } as never;
    climbOneStop(session, view, new Set(['g']));
    climbOneStop(session, view);
    expect(calls).toEqual(['up', 'focus t']);
    const escapes: string[] = [];
    const state = {
      getState: () => ({ focusId: 't', landed: true, overlay: null, selectedId: null }),
      formation: { getState: () => ({}) },
      places: () => [{ id: 't', kind: 'planet', parentId: 'g' }],
      focus: (id: string) => escapes.push(`focus ${id}`) > 0,
      escape: () => escapes.push('escape') > 0,
    } as unknown as Parameters<typeof escapeOneStop>[0];
    escapeOneStop(state, new Set(['g']));
    escapeOneStop(state);
    expect(escapes).toEqual(['escape', 'focus t']);
  });

  it('is at the heart only with the flag set and a galaxy of the read in focus', () => {
    const galaxies = new Set(['g']);
    expect(atHeart(true, 'g', galaxies)).toBe(true);
    expect(atHeart(false, 'g', galaxies)).toBe(false);
    expect(atHeart(true, 'plain', galaxies)).toBe(false);
    expect(atHeart(true, null, galaxies)).toBe(false);
    expect(atHeart(true, 'g', null)).toBe(false);
  });
});
