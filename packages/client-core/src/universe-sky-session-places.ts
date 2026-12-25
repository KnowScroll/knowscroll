/** Reading places: a geography page by page, then its scene manifest and chunks. One system or a whole small map. */
import {
  GeographySnapshotSchema,
  SceneChunkReadSchema,
  SceneChunkSchema,
  SceneManifestReadSchema,
  SceneManifestSchema,
  type GeographyAlias,
  type GeographyObject,
  type GeographyRoute,
  type GeographySnapshot,
  type ReadGeography,
  type SceneChunk,
  type SceneLook,
} from '@knowscroll/contracts';
import {
  abortable,
  checkEnvelopeScope,
  checkScope,
  equal,
  fail,
  ReadFailure,
  SYSTEM_LIMITS,
  UNIVERSE_SCENE_LIMITS,
  WHOLE_MAP_LIMITS,
  validateGeography,
  validateScene,
  type ManifestData,
  type UniverseGeography,
} from './universe-scene-shared';
import type { ReadContext } from './universe-sky-session-held';

type Reach = { readonly kind: 'universe' } | { readonly kind: 'system'; readonly systemId: string };

/**
 * The places of one system (`geography-read.v2`, routes with the system) or, for a map small enough to be read whole,
 * of the whole universe exactly as a client without the sky reads them: no version, routes on every page.
 */
export async function readPlaces(
  { scope }: ReadContext,
  selection: Reach,
  signal: AbortSignal,
  live: () => void,
): Promise<UniverseGeography> {
  const one = selection.kind === 'system';
  const limits = one ? SYSTEM_LIMITS : WHOLE_MAP_LIMITS;
  let cursor: ReadGeography['cursor'];
  let header: GeographySnapshot | undefined;
  const objects: GeographyObject[] = [],
    routes = new Map<string, GeographyRoute>(),
    aliases = new Map<string, GeographyAlias>();
  let lastId = '';
  for (let page = 0; page < (one ? UNIVERSE_SCENE_LIMITS.systemPages : UNIVERSE_SCENE_LIMITS.pages); page++) {
    live();
    const raw = await abortable(signal, () =>
      scope.api.geography.read(
        {
          selection,
          limit: 100,
          ...(one ? { version: 'geography-read.v2' as const } : {}),
          ...(cursor ? { cursor } : {}),
        },
        { signal },
      ),
    );
    live();
    checkEnvelopeScope(scope, raw);
    const parsed = GeographySnapshotSchema.safeParse(raw);
    if (!parsed.success) fail();
    const read = parsed.data;
    checkScope(scope, read.universeId, read.privacyEpoch);
    if (!equal(read.selection, selection)) fail();
    if (read.status === 'unavailable') fail(read.reason === 'snapshot_expired' ? 'refresh_required' : read.reason);
    // A system the sky named is established: empty or still loading is a disagreement, not a map.
    if (read.status === 'empty' || read.status === 'loading') fail('refresh_required');
    if (
      header &&
      (!equal(header.geography, read.geography) ||
        read.personalWatermark < header.personalWatermark ||
        header.status !== read.status)
    )
      fail('refresh_required');
    header = read;
    for (const o of read.page.objects) {
      if (o.id <= lastId) fail('refresh_required');
      lastId = o.id;
      objects.push(o);
    }
    const merge = <T extends { id: string }>(target: Map<string, T>, entries: readonly T[]) => {
      for (const entry of entries) {
        if (target.has(entry.id) && !equal(target.get(entry.id), entry)) fail('refresh_required');
        target.set(entry.id, entry);
      }
    };
    merge(routes, read.page.routes);
    merge(aliases, read.page.aliases);
    if (read.page.continuation.status === 'complete') {
      const candidate: UniverseGeography = {
        universeId: read.universeId,
        privacyEpoch: read.privacyEpoch,
        personalWatermark: read.personalWatermark,
        geography: read.geography,
        status: read.status,
        objects,
        routes: [...routes.values()],
        aliases: [...aliases.values()],
      };
      validateGeography(candidate, limits);
      if (one) {
        const roots = candidate.objects.filter((o) => o.kind === 'system');
        if (roots.length !== 1 || roots[0]!.id !== selection.systemId) fail();
      }
      return candidate;
    }
    cursor = read.page.continuation.cursor;
  }
  return fail('limit');
}

/** What a manifest read and its chunks gave: the same for a system and for a whole map. */
export interface SceneRead {
  readonly read: ManifestData;
  readonly chunks: readonly SceneChunk[];
  readonly looks: readonly SceneLook[];
  readonly readSceneRevision: number;
}

export async function readScene(
  { scope, universeId, capabilities, map }: ReadContext,
  selection: Reach,
  g: UniverseGeography,
  signal: AbortSignal,
  live: () => void,
): Promise<SceneRead> {
  const query = { selection, capabilities };
  const limits = selection.kind === 'system' ? SYSTEM_LIMITS : WHOLE_MAP_LIMITS;
  const previous = selection.kind === 'system' ? map.loaded.get(selection.systemId) : undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    live();
    const raw = await abortable(signal, () => scope.api.scenes.manifest(query, { signal }));
    live();
    checkEnvelopeScope(scope, raw, true);
    const parsed = SceneManifestReadSchema.safeParse(raw);
    if (!parsed.success) fail();
    const read = parsed.data;
    checkScope(scope, read.scope.universeId, read.scope.privacyEpoch);
    if (!equal(read.selection, selection) || !equal(read.capabilities, capabilities)) fail();
    if (!equal(read.currentGeography, g.geography) || read.scope.personalWatermark < g.personalWatermark)
      fail('refresh_required');
    if (
      (map.data && read.sceneRevision < map.data.sceneRevision) ||
      (previous && read.sceneRevision < previous.readSceneRevision)
    )
      fail('refresh_required');
    if (read.status === 'unsupported_version' || read.status === 'empty') fail();
    if (read.status === 'unavailable') fail(read.reason);
    if (read.status === 'loading') fail('temporarily_unavailable');
    const canonicalRead = { ...read, manifest: SceneManifestSchema.parse(read.manifest) };
    const chunks: SceneChunk[] = [];
    let at = 0;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    let failure: unknown;
    const worker = async () => {
      while (at < canonicalRead.manifest.chunks.length && !controller.signal.aborted) {
        const ref = canonicalRead.manifest.chunks[at++]!;
        const reference = {
          universeId: read.scope.universeId,
          privacyEpoch: read.scope.privacyEpoch,
          manifestSceneRevision: read.sceneRevision,
          chunkId: ref.chunkId,
          chunkSceneRevision: ref.sceneRevision,
        };
        try {
          live();
          const rawChunk = await abortable(controller.signal, () =>
            scope.api.scenes.chunk({ ...query, reference }, { signal: controller.signal }),
          );
          live();
          if (controller.signal.aborted) return;
          checkEnvelopeScope(scope, rawChunk, true);
          const parsedChunk = SceneChunkReadSchema.safeParse(rawChunk);
          if (!parsedChunk.success) fail();
          const reply = parsedChunk.data;
          checkScope(scope, reply.scope.universeId, reply.scope.privacyEpoch);
          if (
            !equal(reply.selection, selection) ||
            !equal(reply.capabilities, capabilities) ||
            !equal(reply.reference, reference)
          )
            fail();
          if (reply.status === 'unavailable') {
            if (reply.reason === 'stale_manifest') throw new ReadFailure('stale_manifest');
            fail(reply.reason === 'unknown_chunk' ? 'invalid' : reply.reason);
          }
          if (reply.status !== 'ready') fail();
          if (
            !equal(reply.currentGeography, read.currentGeography) ||
            reply.scope.personalWatermark < read.scope.personalWatermark
          )
            fail('refresh_required');
          const chunk = SceneChunkSchema.parse(reply.chunk);
          const inputs = canonicalRead.manifest.revisions;
          if (
            chunk.revisions.geographyRevision > inputs.geographyRevision ||
            chunk.revisions.structureRevision > inputs.structureRevision ||
            chunk.revisions.activityRevision > inputs.activityRevision ||
            chunk.revisions.personalRevision > inputs.personalRevision
          )
            fail();
          if (
            chunk.objects.length !== ref.objectIds.length ||
            chunk.objects.some((o) => !ref.objectIds.includes(o.objectId))
          )
            fail();
          chunks.push(chunk);
        } catch (error) {
          if (failure === undefined) failure = error;
          controller.abort();
        }
      }
    };
    try {
      await Promise.all(
        Array.from(
          { length: Math.min(UNIVERSE_SCENE_LIMITS.concurrentChunks, canonicalRead.manifest.chunks.length) },
          worker,
        ),
      );
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    live();
    if (failure !== undefined) {
      if (failure instanceof ReadFailure && failure.reason === 'stale_manifest' && attempt === 0) continue;
      if (failure instanceof ReadFailure && failure.reason === 'stale_manifest') fail('refresh_required');
      throw failure instanceof Error ? failure : new ReadFailure('invalid');
    }
    chunks.sort((a, b) => a.chunkId.localeCompare(b.chunkId));
    validateScene({ read: canonicalRead, chunks }, universeId, selection, g, limits);
    return {
      read: canonicalRead,
      chunks,
      looks: canonicalRead.looks ?? [],
      readSceneRevision: read.sceneRevision,
    };
  }
  return fail('refresh_required');
}
