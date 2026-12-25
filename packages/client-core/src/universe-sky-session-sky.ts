/** Reading the sky: every system of the map in one compact entry each, page by page (D-417). */
import {
  SceneSkyReadSchema,
  SKY_LIMITS,
  type ReadSceneSky,
  type SceneSkyRead,
  type SceneSkySystem,
} from '@knowscroll/contracts';
import { abortable, checkEnvelopeScope, checkScope, equal, fail, UNIVERSE_SCENE_LIMITS } from './universe-scene-shared';
import type { ReadContext, SkyData, SkyOutcome } from './universe-sky-session-held';

/** The whole sky, or with `since` only the systems that changed after that scene revision. */
export async function readSky(
  { scope, universeId, capabilities, map }: ReadContext,
  signal: AbortSignal,
  live: () => void,
  since: number | undefined,
): Promise<SkyOutcome> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const entries: SceneSkySystem[] = [];
    let cursor: ReadSceneSky['cursor'];
    let first: SceneSkyRead | undefined;
    let restart = false;
    let lastId = '';
    for (let page = 0; page < UNIVERSE_SCENE_LIMITS.skyPages; page++) {
      live();
      const raw = await abortable(signal, () =>
        scope.api.scenes.sky(
          {
            capabilities,
            limit: SKY_LIMITS.systemsPerPage,
            ...(since === undefined ? {} : { sinceSceneRevision: since }),
            ...(cursor === undefined ? {} : { cursor }),
          },
          { signal },
        ),
      );
      live();
      checkEnvelopeScope(scope, raw, true);
      const parsed = SceneSkyReadSchema.safeParse(raw);
      if (!parsed.success) fail();
      const read = parsed.data;
      checkScope(scope, read.scope.universeId, read.scope.privacyEpoch);
      if (!equal(read.capabilities, capabilities) || read.sinceSceneRevision !== since) fail();
      if (map.data && read.sceneRevision < map.data.sceneRevision) fail('refresh_required');
      if (read.status === 'unsupported_version') return { kind: 'unsupported' };
      if (read.status === 'unavailable') {
        if (read.reason === 'snapshot_expired') {
          restart = true;
          break;
        }
        return { kind: 'unavailable', reason: read.reason };
      }
      if (read.status === 'loading') return { kind: 'loading', pending: read.pendingProjection };
      if (read.status === 'empty') {
        if (page > 0) {
          restart = true;
          break;
        }
        return { kind: 'empty', data: skyData(read, undefined) };
      }
      if (
        first &&
        (read.sceneRevision !== first.sceneRevision || read.scope.personalWatermark < first.scope.personalWatermark)
      ) {
        restart = true;
        break;
      }
      first ??= read;
      for (const entry of read.systems) {
        const id = entry.descriptor.objectId;
        if (id <= lastId) fail('refresh_required');
        lastId = id;
        if (entry.descriptor.parentId !== universeId) fail();
      }
      entries.push(...read.systems);
      if (read.continuation.status === 'complete')
        return {
          kind: 'map',
          data: skyData(read, read.status === 'lagging' ? read.pendingProjection : undefined),
          entries,
          incremental: since !== undefined,
        };
      cursor = read.continuation.cursor;
    }
    if (!restart) fail('limit');
  }
  return fail('refresh_required');
}

function skyData(
  read: Exclude<SceneSkyRead, { status: 'unsupported_version' | 'unavailable' | 'loading' }>,
  pending: SkyData['pending'],
): SkyData {
  return {
    kind: 'systems' in read ? 'map' : 'empty',
    scope: read.scope,
    recordedAt: read.recordedAt,
    currentGeography: read.currentGeography,
    sceneRevision: read.sceneRevision,
    revisions:
      'revisions' in read
        ? read.revisions
        : {
            geographyRevision: read.currentGeography.revision,
            structureRevision: read.currentGeography.structureRevision,
            activityRevision: read.currentGeography.activityRevision,
            sceneRevision: 0,
            personalRevision: read.scope.personalWatermark,
          },
    ...(pending ? { pending } : {}),
  };
}
