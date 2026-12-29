import type { DrawnPicture, Mark } from './replay.js';

/** One part of the drawing through all its pictures: its mark in each, or null where it is not there. */
export type Track = (Mark | null)[];

/** Two marks of one kind that lie no further apart than this are taken for one part that moved, whatever place in the program made them. */
const NEAR = 45;
/** The same part does not get much lighter or thicker: then it is another part in the same place. */
const LIGHTER = 0.15;
const THICKER = 1.4;

const spotsOf = (mark: Mark) => mark.paths.flat();
function alike(one: Mark, other: Mark): boolean {
  const [thin, thick] = one.width < other.width ? [one.width, other.width] : [other.width, one.width];
  return (
    one.ink === other.ink &&
    one.colour.tone === other.colour.tone &&
    one.dashed === other.dashed &&
    Math.abs(one.colour.alpha - other.colour.alpha) < LIGHTER &&
    (one.ink === 'fill' || thick < thin * THICKER) &&
    one.paths.length === other.paths.length &&
    one.paths.every((path, index) => path.length === other.paths[index]?.length)
  );
}
function apart(one: Mark, other: Mark): number {
  const there = spotsOf(other);
  const ways = spotsOf(one).map(([x, y], index) =>
    Math.hypot(x - (there[index]?.[0] ?? x), y - (there[index]?.[1] ?? y)),
  );
  return ways.reduce((sum, way) => sum + way, 0) / Math.max(1, ways.length);
}

const lastOf = (track: Track): Mark | null => track.findLast((mark) => mark !== null) ?? null;

interface Pair {
  readonly mark: number;
  readonly track: number;
}
/** The longest run of pairs in which both sides go up: what lies in front stays in front. */
function inOrder(pairs: readonly Pair[]): readonly Pair[] {
  const runs: Pair[][] = [];
  for (const pair of pairs) {
    const before = runs
      .filter((run) => (run.at(-1)?.track ?? -1) < pair.track)
      .reduce<Pair[]>((best, run) => (run.length > best.length ? run : best), []);
    runs.push([...before, pair]);
  }
  return runs.reduce<Pair[]>((best, run) => (run.length > best.length ? run : best), []);
}

/** Marks of the same place in the program. */
function byPlace(marks: readonly Mark[], tracks: readonly Track[]): readonly Pair[] {
  const places = new Map<string, number>();
  tracks.forEach((track, index) => {
    for (const mark of track) if (mark !== null && !places.has(mark.key)) places.set(mark.key, index);
  });
  return inOrder(
    marks.flatMap((mark, index) => {
      const track = places.get(mark.key);
      const before = track === undefined ? null : lastOf(tracks[track] ?? []);
      return track === undefined || before === null || !alike(before, mark) ? [] : [{ mark: index, track }];
    }),
  );
}

/** Marks that another place in the program drew again, looked for between the parts that are already known. */
function byLooks(marks: readonly Mark[], tracks: readonly Track[], known: readonly Pair[]): readonly Pair[] {
  const all: Pair[] = [];
  const ends = [...known, { mark: marks.length, track: tracks.length }];
  let from: Pair = { mark: -1, track: -1 };
  for (const end of ends) {
    let least = from.track + 1;
    for (let index = from.mark + 1; index < end.mark; index += 1) {
      const mark = marks[index];
      if (mark === undefined) continue;
      let best: { readonly track: number; readonly far: number } | null = null;
      for (let track = least; track < end.track; track += 1) {
        const before = lastOf(tracks[track] ?? []);
        if (before === null || !alike(before, mark)) continue;
        const far = apart(before, mark);
        if (far < NEAR && (best === null || far < best.far)) best = { track, far };
      }
      if (best === null) continue;
      all.push({ mark: index, track: best.track });
      least = best.track + 1;
    }
    if (end.mark < marks.length) all.push(end);
    from = end;
  }
  return all;
}

/** Follows every part through the pictures. The tracks come in the order they are laid down. */
export function tracksOf(pictures: readonly DrawnPicture[]): readonly Track[] {
  let tracks: Track[] = [];
  pictures.forEach(({ marks }, picture) => {
    const pairs = new Map(byLooks(marks, tracks, byPlace(marks, tracks)).map(({ mark, track }) => [track, mark]));
    const taken = new Set(pairs.values());
    const next: Track[] = [];
    let at = 0;
    const bringNew = (): void => {
      for (; at < marks.length && !taken.has(at); at += 1)
        next.push([...Array.from({ length: picture }, () => null), marks[at] ?? null]);
    };
    bringNew();
    tracks.forEach((track, index) => {
      const mark = pairs.get(index);
      next.push([...track, mark === undefined ? null : (marks[mark] ?? null)]);
      if (mark === undefined) return;
      at = mark + 1;
      bringNew();
    });
    tracks = next;
  });
  return tracks;
}
