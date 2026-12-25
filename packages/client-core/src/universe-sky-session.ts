import { QueryObserver } from '@tanstack/react-query';
import { ORPCError } from '@orpc/client';
import { ReadSceneManifestSchema, type SceneClientCapabilities } from '@knowscroll/contracts';
import { apiProblem } from './api-client';
import { ScopeEndedError, type AccountScope } from './account-scope';
import {
  frozen,
  ReadFailure,
  UNIVERSE_SCENE_LIMITS,
  type UniverseSceneSession,
  type UniverseSceneState,
} from './universe-scene-shared';
import { mapParts } from './universe-sky-session-compose';
import {
  admit,
  admitSky,
  eagerLimit,
  effectiveWanted,
  emptyMap,
  forget,
  invalidate,
  setWanted,
  settle,
  type ReadContext,
  type SkyOutcome,
} from './universe-sky-session-held';
import { loadSystem, loadWhole } from './universe-sky-session-load';
import { readSky } from './universe-sky-session-sky';

/**
 * The session of a client that declared `scene-sky.v1` (D-417): a map of any size is read as its sky first, every
 * system in one compact entry, and then one system at a time. `want` names the systems whose planets, regions and
 * routes are loaded; the others stay a sky entry (a label, a place and a haze). A map of at most
 * `UNIVERSE_SCENE_LIMITS.loadedSystems` systems loads whole, so a small universe is drawn exactly as it always was.
 *
 * `UniverseSceneState` keeps its shape: `geography` and `snapshot` hold the loaded systems, `snapshot.read` is a
 * manifest read composed of the sky's stamps and the loaded chunks, and `sky` lists every system.
 */

type ReadOptions = {
  readonly scope: AccountScope;
  readonly capabilities: SceneClientCapabilities;
};

const AUTHORITY_STATUSES = [401, 403, 404, 409];

/** The pauses before the sky is read again by itself, in a row, because the reads of the map did not agree. */
const AGAIN_AFTER_MS = [0, 1000, 2000, 4000] as const;

let nextSession = 0;

export function createSkySceneSession(options: ReadOptions): UniverseSceneSession {
  const { scope } = options;
  const queryPrefix = scope.queryKey('universe-scene', ++nextSession);
  const listeners = new Set<() => void>();
  const capabilities = frozen(
    ReadSceneManifestSchema.parse({ selection: { kind: 'universe' }, capabilities: options.capabilities }).capabilities,
  );
  let state: UniverseSceneState = frozen({ status: 'idle', active: false });
  let active = false,
    ended = false,
    runGeneration = 0,
    loadGeneration = 0,
    running = false,
    refreshRequested = false,
    againInARow = 0,
    againRun = -1;
  let againTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: QueryObserver<number> | undefined;
  let unsubscribeEnd: (() => void) | undefined;

  /** The systems being loaded now. */
  const inFlight = new Map<string, AbortController>();
  /** The systems whose read did not agree with the sky: they wait for the next read of it. */
  const waiting = new Set<string>();
  const map = emptyMap();
  const context: ReadContext = { scope, universeId: scope.account.universeId, capabilities, map };

  const notify = (next: UniverseSceneState) => {
    state = frozen(next);
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        /* A view callback cannot break scope disposal. */
      }
    }
  };
  /** Publishes the standing map with `status`, as the session last drew it. */
  const publish = (
    status: UniverseSceneState['status'],
    extra: Pick<UniverseSceneState, 'reason' | 'pendingProjection'> = {},
  ) => notify({ status, active, ...mapParts(map, capabilities), ...extra });
  const settledStatus = (): UniverseSceneState['status'] =>
    !map.data ? 'loading' : map.data.kind === 'empty' ? 'empty' : map.data.pending ? 'lagging' : 'ready';
  const eagerComplete = () =>
    map.sky.size > eagerLimit || [...map.sky.keys()].every((id) => map.loaded.has(id) || map.failures.has(id));
  const publishSettled = () => {
    if (map.data?.kind === 'map' && !map.firstDrawn) {
      if (!eagerComplete()) return;
      map.firstDrawn = true;
    }
    publish(
      settledStatus(),
      map.data?.pending && map.data.kind === 'map' ? { pendingProjection: map.data.pending } : {},
    );
  };

  // `refresh` resolves once what the new sky made stale is read again.
  const idleWaiters: (() => void)[] = [];
  const needsLoad = () => {
    if (!active || !map.data || map.data.kind !== 'map') return false;
    for (const id of effectiveWanted(map))
      if (map.sky.has(id) && !map.failures.has(id) && (!map.loaded.has(id) || map.stale.has(id))) return true;
    return false;
  };
  const settleIdle = () => {
    if (inFlight.size > 0 || needsLoad()) return;
    // During a run nothing is decided yet: its end gives the failed systems another try.
    if (!refreshRequested && !running) againInARow = 0;
    for (const waiter of idleWaiters.splice(0)) waiter();
  };
  const whenIdle = () =>
    inFlight.size === 0 && !needsLoad() ? Promise.resolve() : new Promise<void>((resolve) => idleWaiters.push(resolve));

  const stop = () => {
    for (const waiter of idleWaiters.splice(0)) waiter();
    clearTimeout(againTimer);
    againTimer = undefined;
    runGeneration++;
    loadGeneration++;
    running = false;
    for (const controller of inFlight.values()) controller.abort();
    inFlight.clear();
    observer?.destroy();
    observer = undefined;
    void scope.queryClient.cancelQueries({ queryKey: queryPrefix });
    scope.queryClient.removeQueries({ queryKey: queryPrefix });
  };
  const dispose = () => {
    if (ended) return;
    ended = true;
    active = false;
    stop();
    forget(map);
    unsubscribeEnd?.();
    unsubscribeEnd = undefined;
    notify({ status: 'ended', active: false });
    listeners.clear();
  };

  const failAuthority = () => {
    stop();
    forget(map);
    notify({ status: 'unavailable', active, reason: 'authority' });
  };
  /**
   * Reads the sky again when a load asked for it, after the pause that is due. Always from a timer: a run asks for it
   * from inside its own query, which would take the request for itself.
   */
  const requestRefresh = () => {
    if (!refreshRequested || running || againTimer !== undefined) return;
    const pause = AGAIN_AFTER_MS[Math.min(againInARow, AGAIN_AFTER_MS.length - 1)];
    againTimer = setTimeout(() => {
      againTimer = undefined;
      againInARow++;
      againRun = runGeneration + 1;
      void observer?.refetch({ cancelRefetch: false });
    }, pause);
  };

  const startLoad = (systemId: string) => {
    const controller = new AbortController();
    inFlight.set(systemId, controller);
    const lifecycle = loadGeneration;
    const live = () => {
      if (ended || !active || !scope.active || controller.signal.aborted || lifecycle !== loadGeneration)
        throw new ScopeEndedError();
    };
    void (async () => {
      try {
        const system = await loadSystem(context, systemId, controller.signal, live);
        live();
        if (admit(map, system)) refreshRequested = true;
        map.failures.delete(systemId);
      } catch (error) {
        if (ended || !active || !scope.active || controller.signal.aborted || lifecycle !== loadGeneration) return;
        const problem = error instanceof ORPCError ? apiProblem(error) : undefined;
        if (
          error instanceof ScopeEndedError ||
          (error instanceof ReadFailure && error.reason === 'authority') ||
          (error instanceof ORPCError && problem?.code !== 'NOT_FOUND' && AUTHORITY_STATUSES.includes(error.status))
        ) {
          failAuthority();
          return;
        }
        if (
          error instanceof ReadFailure &&
          error.reason === 'refresh_required' &&
          againInARow < AGAIN_AFTER_MS.length
        ) {
          waiting.add(systemId);
          refreshRequested = true;
        } else
          map.failures.set(
            systemId,
            error instanceof ReadFailure && error.reason !== 'stale_manifest'
              ? error.reason
              : error instanceof TypeError || (error instanceof ORPCError && !problem)
                ? 'network'
                : 'invalid',
          );
      } finally {
        if (inFlight.get(systemId) === controller) inFlight.delete(systemId);
      }
      if (ended || !active) return;
      invalidate(map);
      if (!running) publishSettled();
      pump();
      requestRefresh();
      settleIdle();
    })();
  };

  /** Starts the loads the wanted systems need, a couple at a time. Nothing waits for the sky read in flight. */
  const pump = () => {
    if (!active || ended || !scope.active || running || !map.data || map.data.kind !== 'map') return;
    for (const id of effectiveWanted(map)) {
      if (inFlight.size >= UNIVERSE_SCENE_LIMITS.concurrentSystems) break;
      if (!map.sky.has(id) || inFlight.has(id) || waiting.has(id) || map.failures.has(id)) continue;
      if (map.loaded.has(id) && !map.stale.has(id)) continue;
      startLoad(id);
    }
  };

  // ---- The run ------------------------------------------------------------------------------------------------

  const run = async (signal: AbortSignal): Promise<number> => {
    const mine = ++runGeneration;
    running = true;
    // This read is the refresh a load may have asked for.
    refreshRequested = false;
    clearTimeout(againTimer);
    againTimer = undefined;
    if (mine !== againRun) againInARow = 0;
    const live = () => {
      if (ended || !active || !scope.active || signal.aborted || mine !== runGeneration) throw new ScopeEndedError();
    };
    try {
      live();
      publish('loading');
      let outcome: SkyOutcome;
      try {
        outcome = await readSky(context, signal, live, map.data?.kind === 'map' ? map.data.sceneRevision : undefined);
        if (outcome.kind === 'map') admitSky(map, outcome);
      } catch (error) {
        if (!(error instanceof ReadFailure) || error.reason !== 'refresh_required') throw error;
        outcome = await readSky(context, signal, live, undefined);
        if (outcome.kind === 'map') admitSky(map, outcome);
      }
      live();
      if (outcome.kind === 'empty') admitSky(map, outcome);
      if (outcome.kind === 'map')
        await loadWhole(context, signal, live, () => {
          refreshRequested = true;
        });
      live();
      settle(map);
      switch (outcome.kind) {
        case 'unsupported':
          forget(map);
          notify({ status: 'unsupported', active });
          break;
        case 'unavailable':
          publish('unavailable', { reason: outcome.reason });
          break;
        case 'loading':
          publish('loading', { pendingProjection: outcome.pending });
          break;
        case 'empty':
        case 'map':
          publishSettled();
      }
    } catch (error) {
      if (ended || !active || !scope.active || signal.aborted || mine !== runGeneration) return mine;
      const authority =
        error instanceof ScopeEndedError ||
        (error instanceof ReadFailure && error.reason === 'authority') ||
        (error instanceof ORPCError && AUTHORITY_STATUSES.includes(error.status));
      if (authority) {
        forget(map);
        publish('unavailable', { reason: 'authority' });
      } else
        publish('unavailable', {
          reason:
            error instanceof ReadFailure && error.reason !== 'stale_manifest'
              ? error.reason
              : error instanceof TypeError || error instanceof ORPCError
                ? 'network'
                : 'invalid',
        });
    } finally {
      if (mine === runGeneration) running = false;
    }
    if (mine === runGeneration && !ended && active) {
      waiting.clear();
      pump();
      requestRefresh();
      settleIdle();
    }
    return mine;
  };

  const start = () => {
    if (ended || !scope.active || active) return;
    active = true;
    observer = new QueryObserver<number>(scope.queryClient, {
      queryKey: [...queryPrefix, JSON.stringify({ kind: 'universe' }), JSON.stringify(capabilities)],
      queryFn: ({ signal }) => run(signal),
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    });
    observer.subscribe(() => {
      /* Observer keeps existing scope invalidations live; run owns state. */
    });
  };
  if (!scope.active || typeof scope.onEnd !== 'function') {
    ended = true;
    state = frozen({ status: 'unavailable', active: false, reason: 'scope_unavailable' });
  } else unsubscribeEnd = scope.onEnd(dispose);

  return {
    getState: () => state,
    subscribe(listener) {
      if (ended) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    resume: start,
    pause() {
      if (ended) return;
      active = false;
      stop();
      notify({ ...state, active });
    },
    want(systemIds) {
      if (ended) return;
      const dropped = setWanted(map, systemIds);
      if (dropped) {
        invalidate(map);
        if (!running && map.data) publishSettled();
      }
      pump();
    },
    async refresh() {
      if (ended || !active || !scope.active) return;
      await observer?.refetch({ cancelRefetch: true });
      await whenIdle();
    },
    dispose,
  };
}
