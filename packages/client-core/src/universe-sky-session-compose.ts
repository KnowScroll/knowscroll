/** The loaded systems as one geography and one manifest read, the shape `UniverseSceneState` publishes. */
import {
  SCENE_LOOK_VERSION,
  WORLD_GENERATOR_VERSION,
  type SceneClientCapabilities,
  type SceneLook,
} from '@knowscroll/contracts';
import { frozen, type ManifestData, type UniverseGeography, type UniverseSceneState } from './universe-scene-shared';
import type { Composite, HeldMap } from './universe-sky-session-held';

/** The loaded systems in the order of the sky, so what is composed does not depend on the order they arrived in. */
const loadedInOrder = (map: HeldMap) => [...map.loaded.values()].sort((a, b) => (a.systemId < b.systemId ? -1 : 1));

function build(map: HeldMap, capabilities: SceneClientCapabilities): Composite | undefined {
  const { data } = map;
  if (!data) return undefined;
  const systems = loadedInOrder(map);
  const objects = systems.flatMap((system) => system.geography.objects);
  const looks = new Map<string, SceneLook>();
  for (const entry of map.sky.values())
    if (entry.haze !== undefined)
      looks.set(entry.descriptor.objectId, {
        schemaVersion: SCENE_LOOK_VERSION,
        generatorVersion: WORLD_GENERATOR_VERSION,
        objectId: entry.descriptor.objectId,
        kind: 'system',
        haze: entry.haze,
      });
  for (const system of systems) for (const look of system.looks) looks.set(look.objectId, look);
  const chunks = systems.flatMap((system) => system.chunks);
  const geography: UniverseGeography = {
    universeId: data.scope.universeId,
    privacyEpoch: data.scope.privacyEpoch,
    personalWatermark: Math.max(data.scope.personalWatermark, ...systems.map((s) => s.geography.personalWatermark)),
    geography: data.currentGeography,
    status: data.kind === 'empty' ? 'empty' : data.pending ? 'lagging' : 'ready',
    objects,
    routes: systems.flatMap((system) => system.geography.routes),
    aliases: systems.flatMap((system) => system.geography.aliases),
  };
  const read = {
    version: 'scene-manifest-read.v1',
    selection: { kind: 'universe' },
    capabilities,
    scope: data.scope,
    recordedAt: data.recordedAt,
    currentGeography: data.currentGeography,
    sceneRevision: data.sceneRevision,
    status: data.kind === 'empty' ? 'empty' : data.pending ? 'lagging' : 'ready',
    manifest: {
      schemaVersion: 'scene-manifest.v1',
      revisions: data.revisions,
      chunks: chunks.map((chunk) => ({
        chunkId: chunk.chunkId,
        sceneRevision: chunk.revisions.sceneRevision,
        objectIds: chunk.objects.map((object) => object.objectId),
      })),
    },
    looks: [...looks.values()],
    ...(data.pending && data.kind === 'map' ? { pendingProjection: data.pending } : {}),
  } as ManifestData;
  return frozen({ geography, snapshot: { read, chunks } });
}

function skyOf(map: HeldMap) {
  map.skyList ??= frozen(
    [...map.sky.values()].sort((a, b) => (a.descriptor.objectId < b.descriptor.objectId ? -1 : 1)),
  );
  return map.skyList;
}

/** What the state carries of the map: nothing before the sky is read. */
export function mapParts(map: HeldMap, capabilities: SceneClientCapabilities): Partial<UniverseSceneState> {
  // Rebuilt only after `invalidate`, so until then every publish carries the same objects.
  const c = (map.composite ??= build(map, capabilities));
  if (!c) return {};
  return {
    geography: c.geography,
    snapshot: c.snapshot,
    sky: { systems: skyOf(map), sceneRevision: map.data!.sceneRevision },
    loadedSystemIds: loadedInOrder(map).map((system) => system.systemId),
    ...(map.failures.size ? { failedSystemIds: [...map.failures.keys()].sort() } : {}),
  };
}
