/**
 * The door to the one scene session: what a client has to declare to get it. The session itself is tested in
 * `universe-sky-session.test.ts` and `universe-sky-session-refusals.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SceneClientCapabilities } from '@knowscroll/contracts';
import { capabilities, disposeHarnesses, harness, skyWorld, systemId } from './test-support/sky-fixture';
import { createUniverseSceneSession, type UniverseSceneCapabilities } from './universe-scene';

afterEach(disposeHarnesses);

describe('what a client has to declare', () => {
  it.each([
    ['no sky', { ...capabilities, sky: undefined }],
    ['no looks', { ...capabilities, looks: undefined }],
    ['only a sky version nobody serves', { ...capabilities, sky: ['scene-sky.v2'] }],
    ['no world-map generator', { ...capabilities, generators: ['silhouette.v1'] }],
    ['no silhouette generator', { ...capabilities, generators: ['worldmap.v1'] }],
    ['an unknown field', { ...capabilities, userAgent: 'private-canary' }],
    ['a detail level outside the schema', { ...capabilities, detail: 'ultra' }],
    ['nothing', undefined],
  ])('refuses %s: no request and no subscription, now or later', async (_name, declared) => {
    const h = harness(skyWorld(3));
    const onEnd = vi.fn();
    const session = createUniverseSceneSession({
      scope: { ...h.scope, onEnd },
      capabilities: declared as UniverseSceneCapabilities,
    });
    const refused = session.getState();
    expect(refused).toEqual({ status: 'unavailable', active: false, reason: 'scope_unavailable' });
    expect(Object.isFrozen(refused)).toBe(true);
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    session.start();
    session.resume();
    session.want([systemId(0)]);
    await session.refresh();
    session.pause();
    session.dispose();
    unsubscribe();
    expect(session.getState()).toBe(refused);
    expect(listener).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    expect(h.calls).toEqual([]);
    expect(h.scope.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('requires the looks and the sky by type, which the wire leaves optional', () => {
    const declared: SceneClientCapabilities = capabilities;
    // @ts-expect-error a client that may not have declared the sky has no session to ask for
    const required: UniverseSceneCapabilities = declared;
    expect(required).toBe(capabilities);
  });
});
