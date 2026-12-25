/** What the session refuses, bounds and fences: answers that disagree, are too big, are not its own or come too late. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  problemDetails,
  type GeographyAlias,
  type GeographyObject,
  type GeographyRoute,
  type SceneChunk,
  type SceneDescriptor,
} from '@knowscroll/contracts';
import {
  account,
  capabilities,
  disposeHarnesses,
  harness,
  id,
  loadedIds,
  planetId,
  settled,
  skyWorld,
  systemId,
  waitLoaded,
  type Call,
  type Handler,
  type SkyWorld,
} from './test-support/sky-fixture';
import { UNIVERSE_SCENE_LIMITS, type UniverseSceneSession, type UniverseSceneState } from './universe-scene';

afterEach(disposeHarnesses);

type Reply = Record<string, unknown>;
interface GeographyReply {
  geography: { revision: number; structureRevision: number; activityRevision: number };
  page: {
    objects: GeographyObject[];
    routes: GeographyRoute[];
    aliases: GeographyAlias[];
    continuation: { status: string; cursor?: Reply };
  };
}
interface ChunkReply {
  scope: Reply;
  selection: Reply;
  reference: Reply;
  chunk: SceneChunk;
}

const selectionKind = (call: Call) => (call.body['selection'] as { kind: string }).kind;
const wholeMap = (calls: readonly Call[]) => calls.filter((call) => selectionKind(call) === 'universe');
const tail = (call: Call) => call.path.replace('/v1/universe/', '');
const all = (count: number) => Array.from({ length: count }, (_, n) => systemId(n));
/** A chunk or manifest reply turned into the refusal the server gives for that read. */
function refusal(reply: unknown, status: string, extra: Reply = {}) {
  const { chunk: _chunk, manifest: _manifest, looks: _looks, ...fields } = reply as Reply;
  return { ...fields, status, ...extra };
}
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function published(session: UniverseSceneSession) {
  const seen: UniverseSceneState[] = [];
  session.subscribe(() => seen.push(session.getState()));
  return seen;
}
/** A map too large to load whole, with its sky read: its systems are read when they are asked for. */
async function large(handler?: Handler, world: SkyWorld = skyWorld(40)) {
  const h = harness(world, handler),
    s = h.make();
  s.start();
  await settled(s);
  return { h, s, seen: published(s) };
}
const drawnObjects = (seen: readonly UniverseSceneState[]) => [
  ...new Set(seen.map((state) => state.geography?.objects.length ?? 0)),
];

describe('one read of a system or a whole map', () => {
  it.each([3, 40])('binds parents and route ends across the chunks of one system (map of %i)', async (count) => {
    const world = skyWorld(count);
    // Each system in three chunks: its route in the first, the route's two planets in the second, the region apart.
    const split = (index: number): SceneChunk[] => {
      const whole = world.chunk(index);
      return [
        [0, 2],
        [2, 4],
        [4, 5],
      ].map(([from, to], part) => ({
        ...whole,
        chunkId: id(900_000 + index * 10 + part),
        objects: whole.objects.slice(from, to),
        routes: part === 0 ? whole.routes : [],
      }));
    };
    const chunksFor = (call: Call) => {
      const selection = call.body['selection'] as { systemId?: string };
      const indexes = selection.systemId ? [world.indexOfSystem(selection.systemId)!] : [...all(count).keys()];
      return indexes.flatMap(split);
    };
    const h = harness(world, (call, fallback) => {
      const reply = fallback() as { manifest?: Reply; reference?: { chunkId: string } };
      if (call.path.endsWith('/manifest/read'))
        return {
          ...reply,
          manifest: {
            ...reply.manifest,
            chunks: chunksFor(call).map((c) => ({
              chunkId: c.chunkId,
              sceneRevision: c.revisions.sceneRevision,
              objectIds: c.objects.map((o) => o.objectId),
            })),
          },
        };
      if (call.path.endsWith('/chunks/read'))
        return { ...reply, chunk: chunksFor(call).find((c) => c.chunkId === reply.reference!.chunkId) };
      return reply;
    });
    const s = h.make();
    expect(h.calls).toHaveLength(0);
    s.start();
    await settled(s);
    const loaded = count > UNIVERSE_SCENE_LIMITS.loadedSystems ? [systemId(1)] : all(count);
    s.want(loaded);
    await waitLoaded(s, loaded);
    const state = s.getState();
    expect(state.geography?.objects).toHaveLength(loaded.length * 5);
    expect(state.geography?.routes).toHaveLength(loaded.length);
    expect(state.snapshot?.chunks).toHaveLength(loaded.length * 3);
    expect(state.snapshot?.chunks.flatMap((c) => c.objects)).toHaveLength(loaded.length * 5);
    expect(state.snapshot?.chunks.flatMap((c) => c.routes)).toHaveLength(loaded.length);
    // The map's revision, the projection's personal revision and the reader's watermark are three different stamps,
    // and chunks that did not change keep their older one.
    expect(state.snapshot?.read.sceneRevision).toBe(20);
    expect(state.snapshot?.read.manifest.revisions.personalRevision).toBe(45);
    expect(state.snapshot?.read.scope.personalWatermark).toBe(50);
    expect(state.snapshot?.chunks.every((c) => c.revisions.sceneRevision === 8)).toBe(true);
    // Read-only POSTs in the scope's name: the sky, then places, their manifest and its chunks.
    expect(
      h.calls.every((c) => c.request.method === 'POST' && c.request.headers.get('x-ks-scope') === h.scope.id),
    ).toBe(true);
    expect(h.calls.map(tail)).toEqual([
      'scenes/sky/read',
      'geography/read',
      'scenes/manifest/read',
      ...Array.from({ length: loaded.length * 3 }, () => 'scenes/chunks/read'),
    ]);
    // The query cache holds completion markers only, and what is published cannot be changed.
    const cached = h.scope.queryClient.getQueryCache().getAll();
    expect(cached.length).toBeGreaterThan(0);
    expect(cached.every((q) => typeof q.state.data === 'number')).toBe(true);
    expect(() => {
      state.snapshot!.chunks[0]!.objects[0]!.label = 'mutated';
    }).toThrow();
  });

  it('keeps a route and an alias once when every page repeats them', async () => {
    const h = harness(skyWorld(1), (call, fallback) => {
      if (!call.path.endsWith('/geography/read')) return fallback();
      call.body['limit'] = 2;
      const reply = fallback() as GeographyReply;
      const alias: GeographyAlias = {
        id: id(81),
        kind: 'alias',
        relationRevision: 2,
        originTransitionId: id(9),
        status: 'current',
        fromObjectId: planetId(0, 0),
        toObjectId: planetId(0, 1),
      };
      return { ...reply, page: { ...reply.page, aliases: [alias] } };
    });
    const s = h.make();
    s.start();
    await waitLoaded(s, all(1));
    expect(s.getState().geography?.routes).toHaveLength(1);
    expect(s.getState().geography?.aliases).toHaveLength(1);
    expect(h.only('/geography/read')).toHaveLength(3);
  });

  it('keeps a withdrawn route in the geography and out of the drawing', async () => {
    const { s } = await large((call, fallback) => {
      if (call.path.endsWith('/geography/read')) {
        const reply = fallback() as GeographyReply;
        return {
          ...reply,
          page: { ...reply.page, routes: reply.page.routes.map((r) => ({ ...r, status: 'withdrawn' })) },
        };
      }
      if (call.path.endsWith('/chunks/read')) {
        const reply = fallback() as ChunkReply;
        return { ...reply, chunk: { ...reply.chunk, routes: [] } };
      }
      return fallback();
    });
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    expect(s.getState().geography?.routes).toMatchObject([{ status: 'withdrawn' }]);
    expect(s.getState().snapshot?.chunks.flatMap((c) => c.routes)).toEqual([]);
  });

  it('draws a system from a lagging manifest, whose older inputs may name a place as it was', async () => {
    const { s } = await large((call, fallback) => {
      if (call.path.endsWith('/manifest/read')) {
        const reply = fallback() as { manifest: { revisions: Reply } };
        return {
          ...reply,
          status: 'lagging',
          pendingProjection: { geographyRevision: 5, personalRevision: 50 },
          manifest: {
            ...reply.manifest,
            revisions: { ...reply.manifest.revisions, geographyRevision: 4, structureRevision: 4 },
          },
        };
      }
      if (call.path.endsWith('/chunks/read')) {
        const { chunk, ...reply } = fallback() as ChunkReply;
        return {
          ...reply,
          chunk: {
            ...chunk,
            revisions: { ...chunk.revisions, geographyRevision: 4, structureRevision: 4 },
            objects: chunk.objects.map((o) => (o.kind === 'system' ? { ...o, label: 'As it was' } : o)),
          },
        };
      }
      return fallback();
    });
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    expect(s.getState().snapshot?.chunks[0]?.objects[0]?.label).toBe('As it was');
  });

  it.each([
    { status: 'loading', reason: 'temporarily_unavailable' },
    { status: 'unavailable', reason: 'temporarily_unavailable' },
    { status: 'unsupported_version', reason: 'invalid' },
  ])('says why a manifest that answers $status cannot be drawn, and draws none of it', async ({ status, reason }) => {
    const h = harness(skyWorld(3), (call, fallback) => {
      if (!call.path.endsWith('/manifest/read')) return fallback();
      if (status === 'loading')
        return refusal(fallback(), status, { pendingProjection: { geographyRevision: 5, personalRevision: 45 } });
      return refusal(fallback(), status, status === 'unavailable' ? { reason: 'temporarily_unavailable' } : {});
    });
    const s = h.make(),
      seen = published(s);
    s.start();
    await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual(all(3)));
    expect(seen.find((state) => state.status === 'unavailable')).toMatchObject({ reason, loadedSystemIds: [] });
    expect(drawnObjects(seen)).toEqual([0]);
    expect(h.only('/chunks/read')).toHaveLength(0);
  });

  it.each(['pending', 'capabilities', 'descriptor'])(
    'refuses a sky with a malformed pending, an unadvertised capability echo or an operational field (%s)',
    async (patch) => {
      const h = harness(skyWorld(3), (call, fallback) => {
        const reply = fallback() as Reply & { systems: { descriptor: SceneDescriptor }[] };
        if (!call.path.endsWith('/sky/read')) return reply;
        const { systems, revisions: _revisions, continuation: _continuation, ...fields } = reply;
        if (patch === 'pending') return { ...fields, status: 'loading' };
        if (patch === 'capabilities') return { ...reply, capabilities: { ...capabilities, detail: 'low' } };
        return {
          ...reply,
          systems: systems.map((entry) => ({
            ...entry,
            descriptor: { ...entry.descriptor, source: 'private-canary' },
          })),
        };
      });
      const s = h.make();
      s.start();
      expect((await settled(s, 'unavailable')).reason).toBe('invalid');
      expect(s.getState().sky).toBeUndefined();
      expect(JSON.stringify(s.getState())).not.toContain('private-canary');
      expect(h.calls).toHaveLength(1);
    },
  );

  it.each(['pending', 'capabilities', 'descriptor'])(
    'refuses a manifest or chunk with a malformed pending, an unadvertised capability echo or an operational field (%s)',
    async (patch) => {
      const h = harness(skyWorld(3), (call, fallback) => {
        const reply = fallback();
        if (call.path.endsWith('/manifest/read') && patch === 'pending') return refusal(reply, 'loading');
        if (call.path.endsWith('/manifest/read') && patch === 'capabilities')
          return { ...(reply as Reply), capabilities: { ...capabilities, detail: 'low' } };
        if (call.path.endsWith('/chunks/read') && patch === 'descriptor') {
          const { chunk, ...fields } = reply as ChunkReply;
          return {
            ...fields,
            chunk: { ...chunk, objects: chunk.objects.map((o) => ({ ...o, source: 'private-canary' })) },
          };
        }
        return reply;
      });
      const s = h.make(),
        seen = published(s);
      s.start();
      await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual(all(3)));
      expect(seen.find((state) => state.status === 'unavailable')?.reason).toBe('invalid');
      expect(drawnObjects(seen)).toEqual([0]);
      expect(JSON.stringify(seen)).not.toContain('private-canary');
    },
  );

  it.each(['foreign', 'reference', 'selection', 'objects', 'parent', 'route', 'unknown'])(
    'refuses a %s chunk without publishing any of its system',
    async (kind) => {
      const { h, s, seen } = await large((call, fallback) => {
        const value = fallback();
        if (!call.path.endsWith('/chunks/read')) return value;
        const reply = value as ChunkReply;
        const { chunk } = reply;
        if (kind === 'foreign') return { ...reply, scope: { ...reply.scope, privacyEpoch: 2 } };
        if (kind === 'reference')
          return {
            ...reply,
            reference: { ...reply.reference, chunkId: id(333) },
            chunk: { ...chunk, chunkId: id(333) },
          };
        if (kind === 'selection') return { ...reply, selection: { kind: 'system', systemId: systemId(2) } };
        if (kind === 'unknown') return refusal(reply, 'unavailable', { reason: 'unknown_chunk' });
        if (kind === 'objects') return { ...reply, chunk: { ...chunk, objects: chunk.objects.slice(1) } };
        if (kind === 'parent')
          return {
            ...reply,
            chunk: {
              ...chunk,
              objects: chunk.objects.map((o) => (o.kind === 'system' ? o : { ...o, parentId: id(555) })),
            },
          };
        return { ...reply, chunk: { ...chunk, routes: chunk.routes.map((r) => ({ ...r, toObjectId: id(555) })) } };
      });
      s.want([systemId(1)]);
      if (kind === 'foreign') {
        await vi.waitFor(() => expect(s.getState().reason).toBe('authority'));
        expect(s.getState().sky).toBeUndefined();
        expect(s.getState().snapshot).toBeUndefined();
      } else {
        await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual([systemId(1)]));
        expect(s.getState().loadedSystemIds).toEqual([]);
        expect(s.getState().snapshot?.chunks).toEqual([]);
      }
      expect(drawnObjects(seen)).toEqual([0]);
      expect(h.only('/chunks/read')).toHaveLength(1);
    },
  );
});

const labelIn = (state: UniverseSceneState, objectId: string) =>
  state.geography?.objects.find((o) => o.id === objectId)?.label;
/**
 * A small map where the read of system 1 is still out when a refresh reads the whole map, and reads it newer than its
 * own sky: system 1 is renamed between the two. `finish` lets the system read be answered and waits until the session
 * is idle. With `behind`, its answers come from a copy that is as old as that sky.
 */
async function overtakenSystemRead({ behind = false } = {}) {
  const world = skyWorld(6),
    asked = deferred(),
    release = deferred();
  let hold = false,
    rename = false,
    atSky: Partial<SkyWorld['w']> = {};
  const copy = () => ({
    geography: world.w.geography,
    sceneRevision: world.w.sceneRevision,
    revisionOf: [...world.w.revisionOf],
    labelOf: [...world.w.labelOf],
  });
  const h = harness(world, async (call, fallback) => {
    const selection = call.body['selection'] as { kind: string; systemId?: string } | undefined;
    const places = call.path.endsWith('/geography/read');
    if (rename && places && selection?.kind === 'universe') {
      rename = false;
      atSky = copy();
      world.w.touch(1, 'Renamed again');
    }
    if (selection?.systemId !== systemId(1)) return fallback();
    if (hold && places) {
      hold = false;
      asked.resolve(undefined);
      await release.promise;
    }
    if (!behind) return fallback();
    const now = copy();
    Object.assign(world.w, atSky);
    const reply = fallback();
    Object.assign(world.w, now);
    return reply;
  });
  const s = h.make();
  s.start();
  await s.refresh();
  // One changed system is read by itself.
  world.w.touch(1, 'Renamed once');
  hold = true;
  void s.refresh();
  await asked.promise;
  // With three more changed, the map is read whole while that read is still out.
  for (const index of [2, 3, 4]) world.w.touch(index, `Changed ${index}`);
  rename = true;
  const whole = new Promise<void>((resolve) => {
    const stop = s.subscribe(() => {
      if (s.getState().status !== 'ready' || labelIn(s.getState(), systemId(1)) !== 'Renamed again') return;
      stop();
      resolve();
    });
  });
  const refreshed = s.refresh();
  await whole;
  const finish = async () => {
    release.resolve(undefined);
    await refreshed;
  };
  return { h, s, finish };
}

describe('reads that disagree with each other', () => {
  it.each(['revision', 'relation', 'order'])(
    'refuses %s pages of a system before asking for its manifest, and reads it again',
    async (kind) => {
      let first: unknown,
        spoiled = false;
      const { h, s, seen } = await large((call, fallback) => {
        if (!call.path.endsWith('/geography/read')) return fallback();
        call.body['limit'] = 2;
        const reply = fallback() as GeographyReply;
        const cursor = call.body['cursor'];
        if (!cursor) first ??= reply;
        if (!cursor || spoiled) return reply;
        spoiled = true;
        const { page } = reply;
        if (kind === 'order') return first;
        if (kind === 'relation')
          return { ...reply, page: { ...page, routes: page.routes.map((r) => ({ ...r, status: 'withdrawn' })) } };
        const revision = reply.geography.revision + 1;
        return {
          ...reply,
          geography: { ...reply.geography, revision, structureRevision: revision },
          page: {
            ...page,
            continuation: {
              ...page.continuation,
              cursor: { ...page.continuation.cursor, geographyRevision: revision },
            },
          },
        };
      });
      s.want([systemId(1)]);
      await waitLoaded(s, [systemId(1)]);
      const places = h.calls.filter((call) => !call.path.endsWith('/sky/read')).map(tail);
      // Two pages, refused; then all three pages again before anything else.
      expect(places.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => 'geography/read'));
      expect(places.slice(5)).toEqual(['scenes/manifest/read', 'scenes/chunks/read']);
      expect(drawnObjects(seen).every((count) => count === 0 || count === 5)).toBe(true);
      expect(s.getState().failedSystemIds).toBeUndefined();
    },
  );

  it('refuses a page whose cursor does not move on, without asking again', async () => {
    const { h, s, seen } = await large((call, fallback) => {
      if (!call.path.endsWith('/geography/read')) return fallback();
      call.body['limit'] = 2;
      const reply = fallback() as GeographyReply;
      const cursor = call.body['cursor'] as Reply | undefined;
      return cursor ? { ...reply, page: { ...reply.page, continuation: { status: 'more', cursor } } } : reply;
    });
    s.want([systemId(1)]);
    await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual([systemId(1)]));
    expect(h.only('/geography/read')).toHaveLength(2);
    expect(h.only('/scenes/manifest/read')).toHaveLength(0);
    expect(drawnObjects(seen)).toEqual([0]);
  });

  it('tries a whole-map read whose pages disagree twice, then reads the systems one at a time', async () => {
    const h = harness(skyWorld(24), (call, fallback) => {
      const reply = fallback() as GeographyReply;
      if (!call.path.endsWith('/geography/read') || selectionKind(call) !== 'universe' || !call.body['cursor'])
        return reply;
      return {
        ...reply,
        page: { ...reply.page, routes: reply.page.routes.map((r) => ({ ...r, status: 'withdrawn' })) },
      };
    });
    const s = h.make(),
      seen = published(s);
    s.start();
    await waitLoaded(s, all(24));
    expect(wholeMap(h.only('/geography/read'))).toHaveLength(4);
    expect(wholeMap(h.only('/scenes/manifest/read'))).toHaveLength(0);
    expect(drawnObjects(seen).every((count) => count === 0 || count === 24 * 5)).toBe(true);
  });

  it('recovers an expired cursor of a whole map with one fresh snapshot', async () => {
    let expired = false;
    const h = harness(skyWorld(24), (call, fallback) => {
      const reply = fallback() as Reply;
      if (!call.path.endsWith('/geography/read') || !call.body['cursor'] || expired) return reply;
      expired = true;
      const { page: _page, ...fields } = reply;
      return { ...fields, status: 'unavailable', reason: 'snapshot_expired' };
    });
    const s = h.make();
    s.start();
    await waitLoaded(s, all(24));
    expect(h.only('/geography/read')).toHaveLength(4);
    expect(wholeMap(h.only('/geography/read'))).toHaveLength(4);
  });

  it.each([1, 2])('reads a system again after %i stale manifest round(s)', async (staleRounds) => {
    let manifests = 0;
    const { h, s } = await large((call, fallback) => {
      if (call.path.endsWith('/manifest/read')) manifests++;
      if (call.path.endsWith('/chunks/read') && manifests <= staleRounds)
        return refusal(fallback(), 'unavailable', { reason: 'stale_manifest' });
      return fallback();
    });
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    expect(manifests).toBe(staleRounds + 1);
    // A second stale answer gives the read up: the places are read again before the third manifest.
    const oneRound = ['scenes/manifest/read', 'scenes/chunks/read'];
    expect(h.calls.filter((call) => !call.path.endsWith('/sky/read')).map(tail)).toEqual([
      'geography/read',
      ...oneRound,
      ...oneRound,
      ...(staleRounds === 2 ? ['geography/read', ...oneRound] : []),
    ]);
  });

  it('gives up a whole-map pass after four stale manifests and reads the systems one at a time', async () => {
    const h = harness(skyWorld(3), (call, fallback) =>
      call.path.endsWith('/chunks/read') && selectionKind(call) === 'universe'
        ? refusal(fallback(), 'unavailable', { reason: 'stale_manifest' })
        : fallback(),
    );
    const s = h.make();
    s.start();
    await waitLoaded(s, all(3));
    expect(wholeMap(h.only('/scenes/manifest/read'))).toHaveLength(4);
    expect(wholeMap(h.only('/geography/read'))).toHaveLength(2);
  });

  it('does not admit a system read at an older scene revision than the sky', async () => {
    let behind = true;
    const { h, s } = await large((call, fallback) => {
      const reply = fallback() as { manifest: { revisions: Reply } };
      if (!call.path.endsWith('/manifest/read') || !behind) return reply;
      behind = false;
      const revisions = { ...reply.manifest.revisions, sceneRevision: 19 };
      return { ...reply, sceneRevision: 19, manifest: { ...reply.manifest, revisions } };
    });
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    expect(h.only('/scenes/manifest/read')).toHaveLength(2);
    expect(h.only('/geography/read')).toHaveLength(2);
  });

  it('refuses a refresh whose sky went back to an older scene revision, and keeps what it drew', async () => {
    const world = skyWorld(40);
    const { s } = await large(undefined, world);
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    const before = s.getState().snapshot;
    world.w.sceneRevision = 19;
    await s.refresh();
    expect(s.getState()).toMatchObject({ status: 'unavailable', reason: 'refresh_required' });
    expect(s.getState().snapshot).toEqual(before);
    expect(s.getState().sky?.sceneRevision).toBe(20);
  });

  it('does not let an older read of one system replace a newer read of the whole map', async () => {
    const { s, finish } = await overtakenSystemRead({ behind: true });
    await finish();
    expect(labelIn(s.getState(), systemId(1))).toBe('Renamed again');
    expect(loadedIds(s)).toContain(systemId(1));
    expect(s.getState().failedSystemIds).toBeUndefined();
  });

  // What happens today, not what should: the sky read the whole map asks for is merged into the run that asks, so it
  // never happens, and it still counts as that refresh's one. A fix for that changes this expectation.
  it('counts a whole map read newer than its sky as the refresh’s one automatic sky read', async () => {
    const { h, s, finish } = await overtakenSystemRead();
    await finish();
    expect(s.getState().status).toBe('ready');
    expect(h.only('/scenes/sky/read')).toHaveLength(3);
  });
});

describe('bounds', () => {
  it('reads a manifest’s chunks at most four at a time', async () => {
    let pending = 0,
      maximum = 0;
    const releases: (() => void)[] = [];
    const h = harness(skyWorld(10), async (call, fallback) => {
      if (!call.path.endsWith('/chunks/read')) return fallback();
      pending++;
      maximum = Math.max(maximum, pending);
      await new Promise<void>((resolve) => releases.push(resolve));
      pending--;
      return fallback();
    });
    const s = h.make();
    s.start();
    await vi.waitFor(() => expect(releases).toHaveLength(4));
    expect(maximum).toBe(4);
    while (s.getState().status !== 'ready') {
      releases.splice(0).forEach((release) => release());
      await vi.waitFor(() => expect(s.getState().status === 'ready' || releases.length > 0).toBe(true));
    }
    expect(maximum).toBe(UNIVERSE_SCENE_LIMITS.concurrentChunks);
    expect(h.only('/chunks/read')).toHaveLength(10);
  });

  it('asks for no further chunk once one of a manifest is refused', async () => {
    let asked = 0;
    const h = harness(skyWorld(10), (call, fallback) => {
      if (!call.path.endsWith('/chunks/read') || selectionKind(call) !== 'universe') return fallback();
      if (++asked === 1) return refusal(fallback(), 'unavailable', { reason: 'unknown_chunk' });
      return new Promise(() => {}); // the others never answer
    });
    const s = h.make();
    s.start();
    await waitLoaded(s, all(10));
    expect(asked).toBe(UNIVERSE_SCENE_LIMITS.concurrentChunks);
  });

  it('stops a whole-map read at its page bound and shows no truncated map', async () => {
    let pages = 0;
    const h = harness(skyWorld(3), (call, fallback) => {
      const reply = fallback() as GeographyReply & { universeId: string; selection: Reply };
      if (!call.path.endsWith('/geography/read') || selectionKind(call) !== 'universe') return reply;
      // A whole map that never ends: a hundred more planets on every page.
      const planet = skyWorld(1)
        .geographyObjects(0)
        .find((o) => o.kind === 'planet')!;
      const first = 2_000_000 + 100 * pages++;
      const objects = Array.from({ length: 100 }, (_, n) => ({ ...planet, id: id(first + n) }));
      const cursor = {
        universeId: account.universeId,
        privacyEpoch: 1,
        geographyRevision: reply.geography.revision,
        selection: reply.selection,
        afterObjectId: objects.at(-1)!.id,
      };
      return { ...reply, page: { objects, routes: [], aliases: [], continuation: { status: 'more', cursor } } };
    });
    const s = h.make(),
      seen = published(s);
    s.start();
    await waitLoaded(s, all(3));
    expect(wholeMap(h.only('/geography/read'))).toHaveLength(UNIVERSE_SCENE_LIMITS.pages);
    expect(wholeMap(h.only('/scenes/manifest/read'))).toHaveLength(0);
    expect(drawnObjects(seen).every((count) => count === 0 || count === 15)).toBe(true);
  });

  it('accepts a whole map of exactly 1000 objects, every identity kept', async () => {
    const world = skyWorld(1);
    const places = world.geographyObjects(0),
      drawn = world.descriptors(0);
    const planet = places.find((o) => o.kind === 'planet')!;
    const objects = [
      places.find((o) => o.kind === 'system')!,
      ...Array.from({ length: 999 }, (_, n) => ({ ...planet, id: id(2_000_000 + n) })),
    ];
    const chunks: SceneChunk[] = Array.from({ length: 10 }, (_, part) => ({
      ...world.chunk(0),
      chunkId: id(3_000_000 + part),
      objects: objects.slice(part * 100, part * 100 + 100).map((o) => ({
        ...drawn.find((d) => d.kind === o.kind)!,
        objectId: o.id,
        label: o.label,
        target: { kind: o.kind, objectId: o.id },
      })),
      routes: [],
    }));
    const h = harness(world, (call, fallback) => {
      const reply = fallback() as GeographyReply & { manifest: Reply; reference: { chunkId: string } };
      if (call.path.endsWith('/geography/read')) {
        const after = (call.body['cursor'] as { afterObjectId: string } | undefined)?.afterObjectId ?? '';
        const rest = objects.filter((o) => o.id > after),
          page = rest.slice(0, call.body['limit'] as number);
        const cursor = {
          universeId: account.universeId,
          privacyEpoch: 1,
          geographyRevision: reply.geography.revision,
          selection: call.body['selection'],
          afterObjectId: page.at(-1)!.id,
        };
        const continuation = rest.length > page.length ? { status: 'more', cursor } : { status: 'complete' };
        return { ...reply, page: { objects: page, routes: [], aliases: [], continuation } };
      }
      if (call.path.endsWith('/manifest/read'))
        return {
          ...reply,
          looks: [],
          manifest: {
            ...reply.manifest,
            chunks: chunks.map((c) => ({
              chunkId: c.chunkId,
              sceneRevision: c.revisions.sceneRevision,
              objectIds: c.objects.map((o) => o.objectId),
            })),
          },
        };
      if (call.path.endsWith('/chunks/read'))
        return { ...reply, chunk: chunks.find((c) => c.chunkId === reply.reference.chunkId) };
      return reply;
    });
    const s = h.make();
    s.start();
    await waitLoaded(s, all(1));
    expect(s.getState().geography?.objects).toHaveLength(1000);
    expect(s.getState().snapshot?.chunks.flatMap((c) => c.objects)).toHaveLength(1000);
    expect(h.only('/geography/read')).toHaveLength(10);
    expect(wholeMap(h.only('/geography/read'))).toHaveLength(10);
  });

  it.each(['chunks', 'bytes'])('refuses a system whose documents are over the %s bound', async (kind) => {
    const { h, s, seen } = await large((call, fallback) => {
      if (kind === 'chunks' && call.path.endsWith('/manifest/read')) {
        const reply = fallback() as { manifest: Reply };
        const many = Array.from({ length: 129 }, (_, n) => ({
          chunkId: id(10_000 + n),
          sceneRevision: 6,
          objectIds: [],
        }));
        return { ...reply, manifest: { ...reply.manifest, chunks: many } };
      }
      if (kind === 'bytes' && call.path.endsWith('/chunks/read')) {
        const { chunk, ...reply } = fallback() as ChunkReply;
        const label = 'x'.repeat(262_145);
        return { ...reply, chunk: { ...chunk, objects: chunk.objects.map((o) => ({ ...o, label })) } };
      }
      return fallback();
    });
    s.want([systemId(1)]);
    await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual([systemId(1)]));
    expect(loadedIds(s)).toEqual([]);
    expect(drawnObjects(seen)).toEqual([0]);
    expect(h.calls.length).toBeLessThanOrEqual(12);
  });

  it('does not retain a system whose manifest alone is over the retained budget', async () => {
    const { s, seen } = await large((call, fallback) => {
      const reply = fallback() as Reply;
      if (!call.path.endsWith('/manifest/read')) return reply;
      // ISO allows any fractional precision (the server writes milliseconds): a valid envelope, far too large.
      return { ...reply, recordedAt: `2026-10-21T00:00:00.${'0'.repeat(UNIVERSE_SCENE_LIMITS.retainedBytes)}Z` };
    });
    s.want([systemId(1)]);
    await vi.waitFor(() => expect(s.getState().failedSystemIds).toEqual([systemId(1)]));
    expect(loadedIds(s)).toEqual([]);
    expect(s.getState().snapshot?.chunks).toEqual([]);
    expect(drawnObjects(seen)).toEqual([0]);
  });
});

describe('whose data it is, and when it may still be used', () => {
  it('re-reads on the existing query invalidation, not while paused, and again when resumed', async () => {
    const h = harness(skyWorld(3)),
      s = h.make();
    s.start();
    await waitLoaded(s, all(3));
    const count = h.calls.length;
    await h.scope.queryClient.invalidateQueries({ queryKey: h.scope.queryKey() });
    expect(h.calls.length).toBeGreaterThan(count);
    // It catches up from the revision it holds.
    expect(h.calls.at(-1)!.body).toMatchObject({ sinceSceneRevision: 20 });
    s.pause();
    const paused = h.calls.length;
    await h.scope.queryClient.invalidateQueries({ queryKey: h.scope.queryKey() });
    expect(h.calls).toHaveLength(paused);
    expect(s.getState().active).toBe(false);
    s.resume();
    await vi.waitFor(() => expect(h.calls.length).toBeGreaterThan(paused));
    await settled(s);
    expect(h.calls.every((c) => /\/(geography|scenes)\/(?:sky\/|manifest\/|chunks\/)?read$/.test(c.path))).toBe(true);
  });

  it('requires a real synchronous end capability before any request or subscription', async () => {
    const h = harness(skyWorld(3));
    const s = h.make(capabilities, { ...h.scope, onEnd: undefined });
    s.start();
    await s.refresh();
    expect(s.getState()).toEqual({ status: 'unavailable', active: false, reason: 'scope_unavailable' });
    expect(h.calls).toEqual([]);
    expect(h.scope.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it.each(['sky', 'chunks'])('purges at once when the scope ends, fencing a late %s reply', async (kind) => {
    const wait = deferred();
    let delay = false,
      late: unknown;
    const { h, s } = await large((call, fallback) => {
      if (!delay || !call.path.endsWith(`/${kind}/read`)) return fallback();
      late = fallback();
      return wait.promise;
    });
    s.want([systemId(1)]);
    await waitLoaded(s, [systemId(1)]);
    const listener = vi.fn();
    s.subscribe(listener);
    delay = true;
    let pending: Promise<void> | undefined;
    if (kind === 'sky') pending = s.refresh();
    else s.want([systemId(1), systemId(2)]);
    await vi.waitFor(() => expect(late).toBeDefined());
    h.scope.end();
    expect(s.getState()).toEqual({ status: 'ended', active: false });
    const notices = listener.mock.calls.length;
    wait.resolve(late);
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(listener).toHaveBeenCalledTimes(notices);
    expect(s.getState()).toEqual({ status: 'ended', active: false });
    const count = h.calls.length;
    s.start();
    s.resume();
    s.want([systemId(3)]);
    await s.refresh();
    expect(h.calls).toHaveLength(count);
    expect(h.scope.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('supersedes an abort-ignoring older read without using its late reply', async () => {
    const world = skyWorld(40),
      wait = deferred();
    let delay = false,
      late: unknown;
    const { s } = await large((call, fallback) => {
      if (!delay || late !== undefined || !call.path.endsWith('/sky/read')) return fallback();
      late = fallback();
      return wait.promise;
    }, world);
    delay = true;
    const older = s.refresh();
    await vi.waitFor(() => expect(late).toBeDefined());
    world.w.touch(1, 'Renamed one');
    await s.refresh();
    const drawn = await settled(s);
    expect(drawn.sky?.sceneRevision).toBe(21);
    wait.resolve(late);
    await older;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(s.getState()).toBe(drawn);
  });

  it('isolates two scope objects with the same account and epoch, and refuses another epoch’s answer', async () => {
    const old = harness(skyWorld(3)),
      next = harness(skyWorld(3));
    const a = old.make(),
      b = next.make();
    a.start();
    b.start();
    await settled(a);
    await settled(b);
    old.scope.end();
    expect(a.getState().status).toBe('ended');
    expect(b.getState().status).toBe('ready');
    const wrong = harness(skyWorld(3), (_call, fallback) => {
      const reply = fallback() as { scope: Reply };
      return { ...reply, scope: { ...reply.scope, privacyEpoch: 2 } };
    });
    const s = wrong.make();
    s.start();
    expect((await settled(s, 'unavailable')).reason).toBe('authority');
  });

  it('refuses a foreign universe even if the account or epoch text otherwise matches', async () => {
    const h = harness(skyWorld(3), undefined, { ...account, accountId: id(200), universeId: id(201) });
    const s = h.make();
    s.start();
    expect((await settled(s, 'unavailable')).reason).toBe('authority');
    expect(s.getState().sky).toBeUndefined();
  });

  it.each(
    ['geography', 'manifest', 'chunks'].flatMap((kind) => [
      { kind, count: 3 },
      { kind, count: 40 },
    ]),
  )(
    'clears an existing view on a foreign $kind envelope even when other refinements fail too (map of $count)',
    async ({ kind, count }) => {
      const world = skyWorld(count);
      let foreign = false;
      const h = harness(world, (call, fallback) => {
        const reply = fallback() as { scope?: Reply };
        if (!foreign || !call.path.endsWith(`/${kind}/read`)) return reply;
        return reply.scope ? { ...reply, scope: { ...reply.scope, privacyEpoch: 2 } } : { ...reply, privacyEpoch: 2 };
      });
      const s = h.make();
      s.start();
      await settled(s);
      // A small map is read whole again when all of it changed; a large one reads the changed system.
      const changed = count > UNIVERSE_SCENE_LIMITS.loadedSystems ? [1] : [0, 1, 2];
      s.want(changed.map(systemId));
      await waitLoaded(s, changed.map(systemId));
      for (const index of changed) world.w.touch(index, 'Renamed');
      foreign = true;
      await s.refresh();
      await vi.waitFor(() => expect(s.getState().reason).toBe('authority'));
      expect(s.getState().status).toBe('unavailable');
      expect(s.getState().sky).toBeUndefined();
      expect(s.getState().snapshot).toBeUndefined();
      expect(s.getState().geography).toBeUndefined();
    },
  );

  it('keeps a server’s problem text out of the state when it refuses authority', async () => {
    let forbidden = false;
    const { s } = await large((_call, fallback) =>
      forbidden
        ? Response.json(
            { ...problemDetails('UNIVERSE_UNAVAILABLE'), detail: 'private-problem-canary' },
            { status: 403 },
          )
        : fallback(),
    );
    forbidden = true;
    await s.refresh();
    await vi.waitFor(() => expect(s.getState().reason).toBe('authority'));
    expect(JSON.stringify(s.getState())).not.toContain('private-problem-canary');
  });
});
