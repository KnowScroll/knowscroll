/**
 * What one session holds of the map: the sky, the systems whose planets are loaded, and why and how they stay, with the
 * rules for taking a read into it and letting systems go. The other parts read it, and some write fields of it directly.
 */
import type {
  SceneChunk,
  SceneClientCapabilities,
  SceneLook,
  SceneSkyRead,
  SceneSkySystem,
} from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import {
  bytes,
  fail,
  frozen,
  UNIVERSE_SCENE_LIMITS,
  type UniverseGeography,
  type UniverseSceneReason,
  type UniverseSceneState,
} from './universe-scene-shared';

/** What the last sky read said, apart from the systems themselves. */
export interface SkyData {
  readonly kind: 'map' | 'empty';
  readonly scope: SceneSkyRead['scope'];
  readonly recordedAt: string;
  readonly currentGeography: SceneSkyRead['currentGeography'];
  readonly sceneRevision: number;
  readonly revisions: {
    readonly geographyRevision: number;
    readonly structureRevision: number;
    readonly activityRevision: number;
    readonly sceneRevision: number;
    readonly personalRevision: number;
  };
  readonly pending?: { readonly geographyRevision: number; readonly personalRevision: number };
}

export type SkyOutcome =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unavailable'; readonly reason: 'limit' | 'temporarily_unavailable' }
  | { readonly kind: 'loading'; readonly pending: { geographyRevision: number; personalRevision: number } }
  | { readonly kind: 'empty'; readonly data: SkyData }
  | {
      readonly kind: 'map';
      readonly data: SkyData;
      readonly entries: readonly SceneSkySystem[];
      readonly incremental: boolean;
    };

/** One system with its planets, as read and validated. */
export interface LoadedSystem {
  readonly systemId: string;
  readonly geography: UniverseGeography;
  readonly chunks: readonly SceneChunk[];
  readonly looks: readonly SceneLook[];
  /** The global scene revision at the system's manifest read: the system changed after it when its sky entry is newer. */
  readonly readSceneRevision: number;
  readonly bytes: number;
}

export interface Composite {
  readonly geography: UniverseGeography;
  readonly snapshot: NonNullable<UniverseSceneState['snapshot']>;
}

export interface HeldMap {
  // The sky.
  sky: Map<string, SceneSkySystem>;
  skyBytes: Map<string, number>;
  skyList: readonly SceneSkySystem[] | undefined;
  data: SkyData | undefined;
  // The systems whose planets are loaded, and why and how they stay.
  readonly loaded: Map<string, LoadedSystem>;
  readonly stale: Set<string>;
  readonly failures: Map<string, UniverseSceneReason>;
  wanted: Set<string>;
  readonly touched: Map<string, number>;
  tick: number;
  /** The loaded systems as one drawing, until something it holds changes. */
  composite: Composite | undefined;
  /** A small map is first drawn once its planets are in, so it appears as it always did, not system by system. */
  firstDrawn: boolean;
}

/** What every read needs: whose data it is, what the client declared and what the session holds already. */
export interface ReadContext {
  readonly scope: AccountScope;
  /** The universe the session was made for. */
  readonly universeId: string;
  readonly capabilities: SceneClientCapabilities;
  readonly map: HeldMap;
}

export const emptyMap = (): HeldMap => ({
  sky: new Map(),
  skyBytes: new Map(),
  skyList: undefined,
  data: undefined,
  loaded: new Map(),
  stale: new Set(),
  failures: new Map(),
  wanted: new Set(),
  touched: new Map(),
  tick: 0,
  composite: undefined,
  firstDrawn: false,
});

/** The planets a sky session is told to wait for have no limit of their own: a map this small is loaded whole. */
export const eagerLimit = UNIVERSE_SCENE_LIMITS.loadedSystems;

export const effectiveWanted = (map: HeldMap): ReadonlySet<string> =>
  map.sky.size <= eagerLimit ? new Set(map.sky.keys()) : map.wanted;

export const invalidate = (map: HeldMap) => {
  map.composite = undefined;
};

/** Lets go of the map. What the person's screen wants is kept when the map is only empty for now. */
export function forget(map: HeldMap, keepWanted = false): void {
  map.sky = new Map();
  map.skyBytes = new Map();
  map.skyList = undefined;
  map.data = undefined;
  map.loaded.clear();
  map.stale.clear();
  map.failures.clear();
  if (!keepWanted) {
    map.wanted = new Set();
    map.touched.clear();
  }
  map.firstDrawn = false;
  invalidate(map);
}

/** Takes a sky read into the held sky and marks the loaded systems that changed for a new read. */
export function admitSky(map: HeldMap, outcome: Extract<SkyOutcome, { kind: 'map' | 'empty' }>): void {
  if (outcome.kind === 'empty') {
    forget(map, true);
    map.data = outcome.data;
    return;
  }
  const next = outcome.incremental ? new Map(map.sky) : new Map<string, SceneSkySystem>();
  const nextBytes = outcome.incremental ? new Map(map.skyBytes) : new Map<string, number>();
  for (const entry of outcome.entries) {
    const id = entry.descriptor.objectId;
    const previous = next.get(id);
    if (previous && previous.sceneRevision > entry.sceneRevision) fail('refresh_required');
    const size = bytes(entry);
    frozen(entry);
    next.set(id, entry);
    nextBytes.set(id, size);
  }
  let total = 0;
  for (const size of nextBytes.values()) total += size;
  if (total > UNIVERSE_SCENE_LIMITS.skyBytes) fail('limit');
  map.sky = next;
  map.skyBytes = nextBytes;
  map.skyList = undefined;
  map.data = outcome.data;
  for (const [id, system] of [...map.loaded]) {
    const entry = map.sky.get(id);
    if (!entry) {
      map.loaded.delete(id);
      map.stale.delete(id);
    } else if (entry.sceneRevision > system.readSceneRevision) {
      // The system changed after it was read. A change elsewhere in the map does not touch it.
      map.stale.add(id);
    }
  }
  invalidate(map);
}

/** Lets go of the systems that are no longer wanted, oldest first, beyond the ones kept for a moment. */
function enforceCap(map: HeldMap): boolean {
  let changed = false;
  const keep = effectiveWanted(map);
  const unwanted = [...map.loaded.keys()]
    .filter((id) => !keep.has(id))
    .sort((a, b) => (map.touched.get(a) ?? 0) - (map.touched.get(b) ?? 0));
  while (unwanted.length > UNIVERSE_SCENE_LIMITS.loadedSystems) {
    const id = unwanted.shift()!;
    map.loaded.delete(id);
    map.stale.delete(id);
    map.touched.delete(id);
    changed = true;
  }
  return changed;
}

const loadedBytes = (map: HeldMap, without?: string) =>
  [...map.loaded.values()].reduce((sum, system) => sum + (system.systemId === without ? 0 : system.bytes), 0);

/** Takes a system read into the map. True when it was read newer than the sky held, which is then to be read again. */
export function admit(map: HeldMap, system: LoadedSystem): boolean {
  if (!map.data || !map.sky.has(system.systemId)) return false;
  let held = loadedBytes(map, system.systemId);
  if (held + system.bytes > UNIVERSE_SCENE_LIMITS.retainedBytes) {
    // Make room with the systems nobody wants, the oldest first.
    const keep = effectiveWanted(map);
    const evictable = [...map.loaded.keys()]
      .filter((id) => id !== system.systemId && !keep.has(id))
      .sort((a, b) => (map.touched.get(a) ?? 0) - (map.touched.get(b) ?? 0));
    for (const id of evictable) {
      if (held + system.bytes <= UNIVERSE_SCENE_LIMITS.retainedBytes) break;
      held -= map.loaded.get(id)!.bytes;
      map.loaded.delete(id);
      map.stale.delete(id);
    }
    if (held + system.bytes > UNIVERSE_SCENE_LIMITS.retainedBytes) fail('limit');
  }
  map.loaded.set(system.systemId, system);
  const entry = map.sky.get(system.systemId)!;
  const g = system.geography.geography;
  // Changed since it was read: read it again. Newer than the sky we hold: read the sky again.
  if (entry.sceneRevision > system.readSceneRevision) map.stale.add(system.systemId);
  else map.stale.delete(system.systemId);
  const newer = system.readSceneRevision > map.data.sceneRevision || g.revision > map.data.currentGeography.revision;
  enforceCap(map);
  invalidate(map);
  return newer;
}

/** The systems whose planets should be loaded from now on. True when the cap let go of loaded ones. */
export function setWanted(map: HeldMap, systemIds: readonly string[]): boolean {
  const next = new Set<string>();
  for (const id of systemIds) {
    if (typeof id !== 'string') continue;
    next.add(id);
    map.touched.set(id, ++map.tick);
    // Asking for a system again is a new reason to try it.
    if (!map.wanted.has(id)) map.failures.delete(id);
  }
  map.wanted = next;
  return enforceCap(map);
}

/** What a finished sky read leaves behind: failed systems get another try, and the cap is applied to what changed. */
export function settle(map: HeldMap): void {
  map.failures.clear();
  enforceCap(map);
  invalidate(map);
}
