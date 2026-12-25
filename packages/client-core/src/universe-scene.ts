import { SceneClientCapabilitiesSchema, supportsSceneSky, type SceneClientCapabilities } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { frozen, type UniverseSceneSession, type UniverseSceneState } from './universe-scene-shared';
import { createSkySceneSession } from './universe-sky-session';

export { UNIVERSE_SCENE_LIMITS } from './universe-scene-shared';
export type {
  UniverseGeography,
  UniverseSceneReason,
  UniverseSceneSession,
  UniverseSceneSnapshot,
  UniverseSceneState,
  UniverseSky,
} from './universe-scene-shared';

/** A map is read as its sky first (D-417), so a client has to name the looks and the sky it can draw. */
export type UniverseSceneCapabilities = SceneClientCapabilities &
  Required<Pick<SceneClientCapabilities, 'looks' | 'sky'>>;

/** What a caller gets whose capabilities the type rules out: a session that reads nothing, now or later. */
function refusedSession(): UniverseSceneSession {
  const state: UniverseSceneState = frozen({ status: 'unavailable', active: false, reason: 'scope_unavailable' });
  const nothing = () => {};
  return {
    getState: () => state,
    subscribe: () => nothing,
    start: nothing,
    resume: nothing,
    pause: nothing,
    want: nothing,
    refresh: () => Promise.resolve(),
    dispose: nothing,
  };
}

/**
 * A scope-object-owned readonly view of the map. QueryObserver consumes existing socket invalidation; its cache contains
 * only a completion marker. Private values live in the session and are synchronously purged. No timer, persistence,
 * observation, queue, provider, raw fetch or client-derived appearance.
 */
export function createUniverseSceneSession(options: {
  readonly scope: AccountScope;
  readonly capabilities: UniverseSceneCapabilities;
}): UniverseSceneSession {
  const declared = SceneClientCapabilitiesSchema.safeParse(options.capabilities);
  if (!declared.success || !supportsSceneSky(declared.data)) return refusedSession();
  return createSkySceneSession({ scope: options.scope, capabilities: declared.data });
}
