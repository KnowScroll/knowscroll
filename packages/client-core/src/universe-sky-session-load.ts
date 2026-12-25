/** Loading planets: one system, or a map small enough to be read whole and split into its systems. */
import {
  bytes,
  fail,
  frozen,
  ReadFailure,
  UNIVERSE_SCENE_LIMITS,
  type UniverseGeography,
} from './universe-scene-shared';
import { eagerLimit, invalidate, type HeldMap, type LoadedSystem, type ReadContext } from './universe-sky-session-held';
import { readPlaces, readScene, type SceneRead } from './universe-sky-session-places';

export async function loadSystem(
  context: ReadContext,
  systemId: string,
  signal: AbortSignal,
  live: () => void,
): Promise<LoadedSystem> {
  const selection = { kind: 'system', systemId } as const;
  const g = await readPlaces(context, selection, signal, live);
  const scene = await readScene(context, selection, g, signal, live);
  return frozen({
    systemId,
    geography: g,
    chunks: scene.chunks,
    looks: scene.looks,
    readSceneRevision: scene.readSceneRevision,
    bytes: bytes(g) + bytes(scene.read) + bytes(scene.chunks),
  });
}

/**
 * Splits a whole-map read into the per-system records the session keeps, so `want`, unloading and refresh work as they do
 * for a map read one system at a time. `undefined` when the chunks do not fall cleanly on systems (the caller then reads
 * the systems one at a time).
 */
function splitWhole(map: HeldMap, g: UniverseGeography, scene: SceneRead): LoadedSystem[] | undefined {
  const byId = new Map(g.objects.map((o) => [o.id, o]));
  const systemOfPlace = (placeId: string): string | undefined => {
    for (let o = byId.get(placeId); o; o = byId.get(o.parent.id)) if (o.kind === 'system') return o.id;
    return undefined;
  };
  const systemIds = g.objects.filter((o) => o.kind === 'system').map((o) => o.id);
  // The sky and the whole read must name the same systems; if they do not, the sky is behind.
  if (systemIds.length !== map.sky.size || systemIds.some((id) => !map.sky.has(id))) fail('refresh_required');
  const ownerOfChunk = new Map<SceneRead['chunks'][number], string>();
  for (const chunk of scene.chunks) {
    const owners = new Set<string | undefined>([
      ...chunk.objects.map((o) => systemOfPlace(o.objectId)),
      ...chunk.routes.map((r) => systemOfPlace(r.fromObjectId)),
    ]);
    const [owner] = [...owners];
    if (owners.size !== 1 || owner === undefined) return undefined;
    ownerOfChunk.set(chunk, owner);
  }
  return systemIds.sort().map((systemId) => {
    const objects = g.objects.filter((o) => systemOfPlace(o.id) === systemId);
    const own = new Set(objects.map((o) => o.id));
    const geography: UniverseGeography = {
      ...g,
      objects,
      routes: g.routes.filter((r) => systemOfPlace(r.fromObjectId) === systemId),
      aliases: g.aliases.filter((a) => systemOfPlace(a.fromObjectId) === systemId),
    };
    const chunks = scene.chunks.filter((chunk) => ownerOfChunk.get(chunk) === systemId);
    const looks = scene.looks.filter((look) => own.has(look.objectId));
    return frozen({
      systemId,
      geography,
      chunks,
      looks,
      readSceneRevision: scene.readSceneRevision,
      bytes: bytes(geography) + bytes(chunks) + bytes(looks),
    });
  });
}

/**
 * A map of at most `loadedSystems` systems is read as a client without the sky reads it: one geography read, one
 * manifest and its chunks four at a time, a single pass behind the sky read, so its first drawing costs what it always
 * cost. A few changed systems of a refresh are cheaper read one at a time, and a map that comes back `limit` (it
 * exceeds what the whole-map reads can hold) is read one system at a time too. Returns whether it loaded the map.
 *
 * `skyIsBehind` is called when what was read is newer than the sky held: at that moment, not after this resolves, so
 * that a sky read that starts in between still clears the request.
 */
export async function loadWhole(
  context: ReadContext,
  signal: AbortSignal,
  live: () => void,
  skyIsBehind: () => void,
): Promise<boolean> {
  const { map } = context;
  if (!map.data || map.data.kind !== 'map' || map.sky.size === 0 || map.sky.size > eagerLimit) return false;
  const needed = [...map.sky.keys()].filter((id) => !map.loaded.has(id) || map.stale.has(id)).length;
  if (needed === 0) return false;
  if (map.loaded.size > 0 && 3 * needed <= map.sky.size + 2) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const g = await readPlaces(context, { kind: 'universe' }, signal, live);
      const scene = await readScene(context, { kind: 'universe' }, g, signal, live);
      const records = splitWhole(map, g, scene);
      if (!records) return false;
      if (records.reduce((sum, record) => sum + record.bytes, 0) > UNIVERSE_SCENE_LIMITS.retainedBytes) return false;
      for (const record of records) {
        map.loaded.set(record.systemId, record);
        if (map.sky.get(record.systemId)!.sceneRevision > record.readSceneRevision) map.stale.add(record.systemId);
        else map.stale.delete(record.systemId);
      }
      if (scene.readSceneRevision > map.data.sceneRevision || g.geography.revision > map.data.currentGeography.revision)
        skyIsBehind();
      invalidate(map);
      return true;
    } catch (error) {
      if (error instanceof ReadFailure && error.reason === 'limit') return false;
      if (error instanceof ReadFailure && error.reason === 'refresh_required') {
        if (attempt === 0) continue;
        return false;
      }
      throw error;
    }
  }
  return false;
}
