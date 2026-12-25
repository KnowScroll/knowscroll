import { expect, vi } from 'vitest';
import {
  problemDetails,
  SCENE_SKY_VERSION,
  type GeographyObject,
  type SceneChunk,
  type SceneDescriptor,
  type SceneLook,
} from '@knowscroll/contracts';
import { createAccountScope, memoryStore, type AccountScope } from '../account-scope';
import {
  createUniverseSceneSession,
  type UniverseSceneCapabilities,
  type UniverseSceneSession,
} from '../universe-scene';

/** Authored protocol fixtures only: a synthetic map served the way the sky and per-system reads answer. */
export const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'sky@fixture.test' };
export const recordedAt = '2026-10-21T00:00:00.000Z';
export const capabilities: UniverseSceneCapabilities = {
  version: 'scene-client.v1',
  descriptors: ['scene-descriptor.v1'],
  chunks: ['scene-chunk.v1'],
  manifests: ['scene-manifest.v1'],
  generators: ['silhouette.v1', 'worldmap.v1'],
  families: ['terraced.v1', 'ridged.v1', 'archipelago.v1'],
  looks: ['scene-look.v1'],
  sky: [SCENE_SKY_VERSION],
  detail: 'full',
  reducedMotion: false,
};

export const systemId = (index: number) => id(10_000 + index * 10);
export const starId = (index: number) => id(10_001 + index * 10);
export const planetId = (index: number, planet: 0 | 1) => id(10_002 + planet + index * 10);
export const regionId = (index: number) => id(10_004 + index * 10);
export const routeId = (index: number) => id(10_005 + index * 10);
export const chunkId = (index: number) => id(900_000 + index);

/** `count` systems, each with a star, two planets, a region of the first planet and a route between the planets. */
export function skyWorld(count: number) {
  const w = {
    count,
    geography: { revision: 5, structureRevision: 5, activityRevision: 0 },
    sceneRevision: 20,
    personalWatermark: 50,
    revisionOf: Array.from({ length: count }, () => 8),
    labelOf: Array.from({ length: count }, (_, index) => `System ${index}`),
    status: 'ready' as 'ready' | 'lagging' | 'loading' | 'empty' | 'unavailable' | 'unsupported_version',
    /** A change to system `index`: its revision and the map's move on together. */
    touch(index: number, label: string) {
      w.geography = {
        revision: w.geography.revision + 1,
        structureRevision: w.geography.structureRevision + 1,
        activityRevision: w.geography.activityRevision,
      };
      w.sceneRevision += 1;
      w.revisionOf[index] = w.sceneRevision;
      w.labelOf[index] = label;
    },
  };
  const geographyObjects = (index: number): GeographyObject[] => {
    const common = { objectRevision: 1, truthStatus: 'factual' as const, originTransitionId: id(9) };
    const activity = { availability: 'available' as const, state: 'active' as const };
    return [
      {
        ...common,
        id: systemId(index),
        kind: 'system',
        label: w.labelOf[index]!,
        activity,
        parent: { kind: 'universe', id: account.universeId },
      },
      {
        ...common,
        id: starId(index),
        kind: 'star',
        label: `Star ${index}`,
        activity,
        parent: { kind: 'system', id: systemId(index) },
      },
      {
        ...common,
        id: planetId(index, 0),
        kind: 'planet',
        label: `Planet ${index}a`,
        activity,
        parent: { kind: 'system', id: systemId(index) },
      },
      {
        ...common,
        id: planetId(index, 1),
        kind: 'planet',
        label: `Planet ${index}b`,
        activity,
        parent: { kind: 'system', id: systemId(index) },
      },
      {
        ...common,
        id: regionId(index),
        kind: 'region',
        label: `Region ${index}`,
        activity,
        parent: { kind: 'planet', id: planetId(index, 0) },
      },
    ].sort((a, b) => (a.id < b.id ? -1 : 1)) as GeographyObject[];
  };
  const descriptors = (index: number): SceneDescriptor[] =>
    geographyObjects(index).map((o, n) => ({
      schemaVersion: 'scene-descriptor.v1',
      generatorVersion: 'silhouette.v1',
      objectId: o.id,
      parentId: o.parent.id,
      kind: o.kind,
      originTransitionId: o.originTransitionId,
      label: o.label,
      truthStatus: o.truthStatus,
      activity: o.activity,
      family: 'terraced.v1',
      seed: 'a'.repeat(32),
      palette: 'cobalt',
      material: 'solid',
      atmosphere: { density: 0.1 },
      detail: { roughness: 0.2 },
      anchor: { x: (index % 50) * 900 + n * 0, y: Math.floor(index / 50) * 900, layer: o.kind === 'system' ? 0 : 2 },
      target: { kind: o.kind, objectId: o.id },
    }));
  const revisions = () => ({
    geographyRevision: w.geography.revision,
    structureRevision: w.geography.structureRevision,
    activityRevision: w.geography.activityRevision,
    sceneRevision: w.sceneRevision,
    personalRevision: 45,
  });
  const chunk = (index: number): SceneChunk => ({
    schemaVersion: 'scene-chunk.v1',
    chunkId: chunkId(index),
    revisions: { ...revisions(), sceneRevision: w.revisionOf[index]! },
    objects: descriptors(index),
    routes: [
      {
        id: routeId(index),
        fromObjectId: planetId(index, 0),
        toObjectId: planetId(index, 1),
        originTransitionId: id(9),
        truthStatus: 'factual',
      },
    ],
  });
  const looks = (index: number): SceneLook[] => {
    const base = { schemaVersion: 'scene-look.v1', generatorVersion: 'worldmap.v1' } as const;
    return [
      { ...base, objectId: systemId(index), kind: 'system', haze: 'teal' },
      ...([0, 1] as const).map((planet): SceneLook => ({
        ...base,
        objectId: planetId(index, planet),
        kind: 'planet',
        type: 'lush',
        rings: false,
        moon: false,
        hueShift: 0,
        variant: planet,
        siteCount: 6,
      })),
      { ...base, objectId: regionId(index), kind: 'region', site: 0 },
    ];
  };
  const indexOfSystem = (systemIdValue: string) =>
    Array.from({ length: w.count }, (_, n) => n).find((n) => systemId(n) === systemIdValue);
  return { w, geographyObjects, descriptors, chunk, looks, indexOfSystem, revisions };
}
export type SkyWorld = ReturnType<typeof skyWorld>;

export interface Call {
  path: string;
  body: Record<string, unknown>;
  request: Request;
}
export type Handler = (call: Call, fallback: () => unknown) => unknown;
const scopes: AccountScope[] = [],
  sessions: UniverseSceneSession[] = [];
/** Every test file that makes a harness runs this after each test. */
export function disposeHarnesses() {
  for (const s of sessions.splice(0)) s.dispose();
  for (const s of scopes.splice(0)) s.end();
}

export function harness(world: SkyWorld, handler?: Handler, scopeAccount = account) {
  const { w } = world;
  const calls: Call[] = [];
  const envelope = (body: Record<string, unknown>) => ({
    scope: { universeId: account.universeId, privacyEpoch: 1, personalWatermark: w.personalWatermark },
    recordedAt,
    currentGeography: w.geography,
    sceneRevision: w.sceneRevision,
    capabilities: body['capabilities'],
  });
  const sky = (body: Record<string, unknown>) => {
    const since = body['sinceSceneRevision'] as number | undefined;
    const cursor = body['cursor'] as { sceneRevision: number; afterSystemId: string } | undefined;
    const fields = {
      version: 'scene-sky-read.v1',
      ...envelope(body),
      ...(since === undefined ? {} : { sinceSceneRevision: since }),
    };
    if (w.status === 'unsupported_version') return { ...fields, status: 'unsupported_version' };
    if (w.status === 'unavailable') return { ...fields, status: 'unavailable', reason: 'temporarily_unavailable' };
    if (w.status === 'empty') return { ...fields, status: 'empty' };
    if (cursor && cursor.sceneRevision !== w.sceneRevision)
      return { ...fields, status: 'unavailable', reason: 'snapshot_expired' };
    const all = Array.from({ length: w.count }, (_, n) => n)
      .filter((n) => since === undefined || w.revisionOf[n]! > since)
      .sort((a, b) => (systemId(a) < systemId(b) ? -1 : 1))
      .filter((n) => cursor === undefined || systemId(n) > cursor.afterSystemId);
    const page = all.slice(0, body['limit'] as number);
    const systems = page.map((n) => ({
      descriptor: world.descriptors(n).find((d) => d.kind === 'system')!,
      haze: 'teal',
      planetCount: 2,
      sceneRevision: w.revisionOf[n]!,
    }));
    const pending = { geographyRevision: w.geography.revision, personalRevision: 45 };
    if (w.status === 'loading') return { ...fields, status: 'loading', pendingProjection: pending };
    const revisions =
      w.status === 'lagging'
        ? {
            ...world.revisions(),
            geographyRevision: w.geography.revision - 1,
            structureRevision: w.geography.structureRevision - 1,
          }
        : world.revisions();
    return {
      ...fields,
      status: w.status,
      revisions,
      systems,
      continuation:
        all.length > page.length
          ? {
              status: 'more',
              cursor: { sceneRevision: w.sceneRevision, afterSystemId: systems.at(-1)!.descriptor.objectId },
            }
          : { status: 'complete' },
      ...(w.status === 'lagging' ? { pendingProjection: pending } : {}),
    };
  };
  const indexesOf = (body: Record<string, unknown>): number[] | undefined => {
    const selection = body['selection'] as { kind: 'universe' } | { kind: 'system'; systemId: string };
    if (selection.kind === 'universe') return Array.from({ length: w.count }, (_, n) => n);
    const index = world.indexOfSystem(selection.systemId);
    return index === undefined ? undefined : [index];
  };
  const routeOf = (index: number) => ({
    id: routeId(index),
    kind: 'route' as const,
    relationRevision: 2,
    originTransitionId: id(9),
    status: 'current' as const,
    fromObjectId: planetId(index, 0),
    toObjectId: planetId(index, 1),
    truthStatus: 'factual' as const,
  });
  // The longest chain of requests, counting a request as one round after the latest that had finished when it began.
  let finishedRound = 0,
    longestChain = 0;
  const fetch = vi.fn(async (request: Request) => {
    const round = finishedRound + 1;
    longestChain = Math.max(longestChain, round);
    const call = {
      path: new URL(request.url).pathname,
      body: (await request.json()) as Record<string, unknown>,
      request,
    };
    calls.push(call);
    const fallback = () => {
      if (call.path.endsWith('/scenes/sky/read')) return sky(call.body);
      const indexes = indexesOf(call.body);
      if (indexes === undefined) return problemDetails('NOT_FOUND');
      if (call.path.endsWith('/geography/read')) {
        // `geography-read.v2` carries no routes in the universe selection; without it every page carries them all.
        const v2 = call.body['version'] === 'geography-read.v2';
        const selection = call.body['selection'] as { kind: string };
        const after = (call.body['cursor'] as { afterObjectId: string } | undefined)?.afterObjectId ?? '';
        const remaining = indexes
          .flatMap((index) => world.geographyObjects(index))
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .filter((o) => o.id > after);
        const page = remaining.slice(0, call.body['limit'] as number);
        return {
          version: 'geography-snapshot.v1',
          universeId: account.universeId,
          privacyEpoch: 1,
          personalWatermark: w.personalWatermark,
          recordedAt,
          geography: w.geography,
          selection,
          status: 'ready',
          page: {
            objects: page,
            routes: v2 && selection.kind === 'universe' ? [] : indexes.map(routeOf),
            aliases: [],
            continuation:
              remaining.length > page.length
                ? {
                    status: 'more',
                    cursor: {
                      universeId: account.universeId,
                      privacyEpoch: 1,
                      geographyRevision: w.geography.revision,
                      selection,
                      afterObjectId: page.at(-1)!.id,
                    },
                  }
                : { status: 'complete' },
          },
        };
      }
      if (call.path.endsWith('/scenes/manifest/read'))
        return {
          version: 'scene-manifest-read.v1',
          ...envelope(call.body),
          selection: call.body['selection'],
          status: 'ready',
          manifest: {
            schemaVersion: 'scene-manifest.v1',
            revisions: world.revisions(),
            chunks: indexes.map((index) => ({
              chunkId: chunkId(index),
              sceneRevision: w.revisionOf[index]!,
              objectIds: world.descriptors(index).map((d) => d.objectId),
            })),
          },
          ...(call.body['capabilities'] && (call.body['capabilities'] as { looks?: unknown }).looks
            ? { looks: indexes.flatMap((index) => world.looks(index)) }
            : {}),
        };
      const asked = (call.body['reference'] as { chunkId: string }).chunkId;
      const owner = Array.from({ length: w.count }, (_, n) => n).find((n) => chunkId(n) === asked) ?? indexes[0]!;
      return {
        version: 'scene-chunk-read.v1',
        ...envelope(call.body),
        selection: call.body['selection'],
        reference: call.body['reference'],
        status: 'ready',
        chunk: world.chunk(owner),
      };
    };
    const reply = handler ? await handler(call, fallback) : fallback();
    finishedRound = Math.max(finishedRound, round);
    return reply instanceof Response ? reply : Response.json(reply);
  });
  const scope = createAccountScope({
    account: scopeAccount,
    baseUrl: 'https://sky.fixture.test',
    fetch,
    authorization: () => undefined,
    store: memoryStore(),
  });
  scopes.push(scope);
  const make = (caps = capabilities, given = scope) => {
    const session = createUniverseSceneSession({ scope: given, capabilities: caps });
    sessions.push(session);
    return session;
  };
  const only = (suffix: string) => calls.filter((call) => call.path.endsWith(suffix));
  return { world, calls, fetch, scope, make, only, rounds: () => longestChain };
}
export async function settled(session: UniverseSceneSession, status = 'ready') {
  await vi.waitFor(() => expect(session.getState().status).toBe(status), { timeout: 5000 });
  return session.getState();
}
export const loadedIds = (session: UniverseSceneSession) => session.getState().loadedSystemIds ?? [];
export const waitLoaded = (session: UniverseSceneSession, expected: readonly string[]) =>
  vi.waitFor(() => expect([...loadedIds(session)].sort()).toEqual([...expected].sort()), { timeout: 5000 });
