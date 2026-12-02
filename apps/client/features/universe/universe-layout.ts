import type { SceneDescriptor, SceneRoute } from '@knowscroll/scene-core';

/**
 * Pure placement rules of the Universe screens. Every position derives from persisted anchors
 * (never from a sibling index or from activity), so a place keeps its spot when others arrive and
 * size never encodes how much was watched or read (D-006 m). No React, no clocks.
 */
export interface Vec {
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface UniverseIndex {
  readonly byId: ReadonlyMap<string, SceneDescriptor>;
  readonly systems: readonly SceneDescriptor[];
  readonly stars: ReadonlyMap<string, SceneDescriptor>;
  readonly planets: ReadonlyMap<string, readonly SceneDescriptor[]>;
  readonly regions: ReadonlyMap<string, readonly SceneDescriptor[]>;
  readonly routes: readonly SceneRoute[];
  /**
   * How many planets each system has, from the sky (D-417): a system whose planets are not loaded lists none, and this still
   * says how many it has. Absent for a map that holds everything it draws.
   */
  readonly planetCounts: ReadonlyMap<string, number>;
  /** The systems whose planets are loaded. Absent: every system is, as on a map that loads whole. */
  readonly loaded: ReadonlySet<string> | undefined;
}

/** Planets a system has: the ones listed, or, while they are not loaded, the sky's count. */
export const planetCountOf = (index: UniverseIndex, systemId: string): number =>
  Math.max(index.planets.get(systemId)?.length ?? 0, index.planetCounts.get(systemId) ?? 0);
/** Whether a system's planets, regions and routes are in hand. */
export const planetsLoaded = (index: UniverseIndex, systemId: string): boolean =>
  index.loaded === undefined || index.loaded.has(systemId);

const byLabel = (a: SceneDescriptor, b: SceneDescriptor) =>
  a.label.localeCompare(b.label) || a.objectId.localeCompare(b.objectId);

/** Groups descriptors by their parent. Order inside a group is by label, only for stable output. */
export function indexUniverse(
  descriptors: readonly SceneDescriptor[],
  routes: readonly SceneRoute[],
  sky?: { readonly planetCounts: ReadonlyMap<string, number>; readonly loaded: ReadonlySet<string> },
): UniverseIndex {
  const byId = new Map(descriptors.map((d) => [d.objectId, d]));
  const stars = new Map<string, SceneDescriptor>();
  const planets = new Map<string, SceneDescriptor[]>();
  const regions = new Map<string, SceneDescriptor[]>();
  const push = (groups: Map<string, SceneDescriptor[]>, parentId: string, d: SceneDescriptor) =>
    groups.set(parentId, [...(groups.get(parentId) ?? []), d]);
  for (const d of descriptors) {
    if (d.kind === 'star') stars.set(d.parentId, d);
    else if (d.kind === 'planet') push(planets, d.parentId, d);
    else if (d.kind === 'region') push(regions, d.parentId, d);
  }
  for (const group of [...planets.values(), ...regions.values()]) group.sort(byLabel);
  return {
    byId,
    systems: descriptors.filter((d) => d.kind === 'system').sort(byLabel),
    stars,
    planets,
    regions,
    routes,
    planetCounts: sky?.planetCounts ?? new Map(),
    loaded: sky?.loaded,
  };
}

/** Which of the three screens a focused place opens: the whole map, a system (U02) or a planet (U03). */
export type UniverseView =
  | { readonly kind: 'universe' }
  | { readonly kind: 'system'; readonly system: SceneDescriptor }
  | {
      readonly kind: 'planet';
      readonly planet: SceneDescriptor;
      /** On the planet's landed map (U04) rather than its globe (U03). A chosen region is always on the map. */
      readonly landed: boolean;
      readonly selectedRegion?: SceneDescriptor;
    };

export function viewFor(index: UniverseIndex, focusId: string | null, landed = false): UniverseView {
  const focus = focusId ? index.byId.get(focusId) : undefined;
  if (!focus) return { kind: 'universe' };
  if (focus.kind === 'system') return { kind: 'system', system: focus };
  if (focus.kind === 'star') {
    const system = index.byId.get(focus.parentId);
    return system ? { kind: 'system', system } : { kind: 'universe' };
  }
  if (focus.kind === 'planet') return { kind: 'planet', planet: focus, landed };
  const planet = index.byId.get(focus.parentId);
  return planet ? { kind: 'planet', planet, landed: true, selectedRegion: focus } : { kind: 'universe' };
}

export interface LabelRequest {
  readonly id: string;
  /** Screen position of the thing being named. */
  readonly anchor: Vec;
  /** Distance from the anchor to clear its body. */
  readonly clearance: number;
  readonly width: number;
  readonly height: number;
  /** Higher first. Ties keep input order. */
  readonly priority: number;
}
export interface PlacedLabel {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const overlaps = (a: PlacedLabel, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A slid label still runs at least this many points past its anchor on both sides, so it reads as that place's name. */
export const SLIDE_REACH = 8;
/** A slid label is tried every this many points along, nearest the centred spot first. */
const SLIDE_STEP = 4;

/** Where a label `width` wide may slide along under or over `anchorX` and stay on a screen `boundsWidth` wide. */
function slideSpots(anchorX: number, width: number, boundsWidth: number): number[] {
  const least = Math.max(0, anchorX + SLIDE_REACH - width);
  const most = Math.min(boundsWidth - width, anchorX - SLIDE_REACH);
  if (most < least) return [];
  const spots: number[] = [];
  for (let x = least; x < most; x += SLIDE_STEP) spots.push(x);
  spots.push(most);
  const centred = anchorX - width / 2;
  return spots.sort((a, b) => Math.abs(a - centred) - Math.abs(b - centred));
}

/**
 * Labels never overlap each other or a blocker (a body or control). A label that finds no free
 * spot (below, above, right, left of its anchor) is left out; its body keeps its accessible name.
 * With `slide`, a label that fits none of those may also slide along under or over its anchor,
 * nearest the centred spot first, still running {@link SLIDE_REACH} past it on both sides (a wide
 * name beside the rail on a phone). The old look never asks for it, so it places its labels exactly
 * as it did.
 */
export function placeLabels(
  requests: readonly LabelRequest[],
  bounds: Size,
  blockers: readonly { x: number; y: number; width: number; height: number }[] = [],
  options: { readonly slide?: boolean } = {},
): readonly PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const ordered = requests
    .map((request, order) => ({ request, order }))
    .sort((a, b) => b.request.priority - a.request.priority || a.order - b.order);
  for (const { request } of ordered) {
    const { anchor, clearance, width, height } = request;
    const below = anchor.y + clearance;
    const above = anchor.y - clearance - height;
    const candidates = [
      { x: anchor.x - width / 2, y: below },
      { x: anchor.x - width / 2, y: above },
      { x: anchor.x + clearance, y: anchor.y - height / 2 },
      { x: anchor.x - clearance - width, y: anchor.y - height / 2 },
      ...(options.slide === true
        ? [below, above].flatMap((y) => slideSpots(anchor.x, width, bounds.width).map((x) => ({ x, y })))
        : []),
    ];
    const spot = candidates.find((candidate) => {
      const box = { id: request.id, ...candidate, width, height };
      return (
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + width <= bounds.width &&
        box.y + height <= bounds.height &&
        !placed.some((other) => overlaps(box, other)) &&
        !blockers.some((blocker) => overlaps(box, blocker))
      );
    });
    if (spot) placed.push({ id: request.id, ...spot, width, height });
  }
  return placed;
}

/** No recent activity. Quiet only changes how a place is drawn and listed, never whether it exists. */
export const isQuiet = (place: SceneDescriptor) =>
  place.activity.availability === 'available' && place.activity.state === 'quiet';
