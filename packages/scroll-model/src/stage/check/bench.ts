import type { Bounds } from '../drawing.js';
import type { BenchPart, BenchStage, BoxSize, Move } from '../language.js';
import { boundsOfPart, fittedSize } from '../layout/bench-part.js';
import { PIECES } from '../pieces/index.js';
import type { Faults } from './fault.js';

/** An object that fills less than this much of the sheet, in width or in height, is too small to see on a phone. */
const LEAST_REACH = 62;
/** How far a part may go over the edge of the sheet. */
const OVER_THE_EDGE = 12;
/** A piece smaller than this, in both ways, is a speck on a phone. */
const LEAST_PIECE = 7;
/** With this much of it covered nobody can see a part any more. */
const COVERED = 0.9;

export function checkBench(stage: BenchStage, faults: Faults): void {
  const ids = stage.parts.map((part) => part.id);
  faults.at('parts').need(new Set(ids).size === ids.length, 'two parts have the same id');
  const all = stage.parts.map(boundsOfPart);
  const reach = Math.max(
    Math.max(...all.map(({ right }) => right)) - Math.min(...all.map(({ left }) => left)),
    Math.max(...all.map(({ bottom }) => bottom)) - Math.min(...all.map(({ top }) => top)),
  );
  faults
    .at('parts')
    .need(
      reach >= LEAST_REACH,
      `the object is small: let it fill the sheet, about 80 of the 100 units, and not ${Math.round(reach)}`,
    );
  stage.parts.forEach((part) => checkPiece(part, faults.at('parts', part.id)));
  stage.beats.forEach((beat, index) => {
    const where = faults.at('beats', index);
    beat.moves?.forEach((move, at) => checkMove(stage, move, where.at('moves', at)));
    if (beat.close !== undefined)
      where.at('close').need(ids.includes(beat.close), `there is no part "${beat.close}"`, ids);
  });
  checkCovered(stage, faults);
}

function checkPiece(part: BenchPart, faults: Faults): void {
  if ('strokes' in part) return;
  const [width, height] = fittedSize(part.is, part.size);
  faults
    .at('size')
    .need(
      Math.max(width, height) >= LEAST_PIECE,
      `the ${part.is} is too small to see: give it at least ${LEAST_PIECE}`,
    );
  const { left, right, top, bottom } = boundsOfPart(part);
  const inside =
    left > -OVER_THE_EDGE && top > -OVER_THE_EDGE && right < 100 + OVER_THE_EDGE && bottom < 100 + OVER_THE_EDGE;
  faults
    .at('at')
    .need(
      inside || part.hidden === true,
      `"${part.id}" is cut off by the edge: "at" is its middle, and the sheet ends at 0 and 100`,
    );
  if (part.state !== undefined) checkState(part, part.state, faults.at('state'));
}

function checkState(part: BenchPart, state: string, faults: Faults): void {
  if ('strokes' in part) return faults.add(`"${part.id}" is drawn by you and has no states: show, hide or move it`);
  const { states } = PIECES[part.is];
  faults.need(states.includes(state), `"${part.is}" has no state "${state}"`, states);
}

function checkMove(stage: BenchStage, move: Move, faults: Faults): void {
  const part = stage.parts.find((candidate) => candidate.id === move.part);
  if (part === undefined) {
    return faults.at('part').add(
      `there is no part "${move.part}"`,
      stage.parts.map((candidate) => candidate.id),
    );
  }
  switch (move.do) {
    case 'slide':
      return checkSlide(part, move, faults);
    case 'bend':
      return checkBend(part, move, faults);
    case 'become':
      return checkState(part, move.state, faults.at('state'));
    case 'grow':
      faults.need('is' in part, `"${part.id}" is drawn by you and cannot grow: only a ready piece can`);
      return;
    case 'turn':
    case 'show':
    case 'hide':
  }
}

function checkSlide(part: BenchPart, move: Extract<Move, { do: 'slide' }>, faults: Faults): void {
  const bounds = boundsOfPart(part);
  const inside =
    bounds.left + move.right > -OVER_THE_EDGE &&
    bounds.right + move.right < 100 + OVER_THE_EDGE &&
    bounds.top + move.down > -OVER_THE_EDGE &&
    bounds.bottom + move.down < 100 + OVER_THE_EDGE;
  // A key waits beside the lock before it goes in: whole outside is a place too, but half cut off by the edge is a fault.
  const waits = bounds.left + move.right >= 100 || bounds.right + move.right <= 0 || bounds.bottom + move.down <= 0;
  faults.need(
    inside || waits,
    `"${move.part}" is cut off by the edge of the sheet: right and down are counted from where it was drawn`,
  );
}

function checkBend(part: BenchPart, move: Extract<Move, { do: 'bend' }>, faults: Faults): void {
  const courses =
    'strokes' in part ? part.strokes.flatMap((stroke) => ('points' in stroke ? [stroke.points] : [])) : [];
  const course = courses[0];
  if (course === undefined || courses.length > 1)
    return faults.add(
      `only a part you drew with exactly one line or shape can bend, and "${move.part}" has ${courses.length}`,
    );
  faults
    .at('points')
    .need(
      course.length === move.points.length,
      `it has ${course.length} points: give it ${course.length} again, not ${move.points.length}`,
    );
}

interface Place {
  readonly shown: boolean;
  readonly right: number;
  readonly down: number;
  readonly size: BoxSize | null;
}
const HERE: Place = { shown: true, right: 0, down: 0, size: null };

function placeAfter(place: Place, move: Move): Place {
  switch (move.do) {
    case 'slide':
      return { ...place, right: move.right, down: move.down };
    case 'grow':
      return { ...place, size: move.size };
    case 'show':
      return { ...place, shown: true };
    case 'hide':
      return { ...place, shown: false };
    case 'turn':
    case 'bend':
    case 'become':
      return place;
  }
}

function boundsAt(part: BenchPart, { right, down, size }: Place): Bounds {
  const { left, right: end, top, bottom } = boundsOfPart('is' in part && size !== null ? { ...part, size } : part);
  return { left: left + right, right: end + right, top: top + down, bottom: bottom + down };
}

const areaOf = ({ left, right, top, bottom }: Bounds): number => Math.max(0, right - left) * Math.max(0, bottom - top);
const shareUnder = (one: Bounds, over: Bounds): number =>
  areaOf({
    left: Math.max(one.left, over.left),
    right: Math.min(one.right, over.right),
    top: Math.max(one.top, over.top),
    bottom: Math.min(one.bottom, over.bottom),
  }) / Math.max(1, areaOf(one));

/** A part that lies wholly behind a solid piece cannot be seen, and whoever wrote the bench did not mean that. */
function checkCovered(stage: BenchStage, faults: Faults): void {
  const places = new Map(stage.parts.map((part) => [part.id, { ...HERE, shown: part.hidden !== true }]));
  const told = new Set<string>();
  stage.beats.forEach((beat, index) => {
    for (const move of beat.moves ?? []) places.set(move.part, placeAfter(places.get(move.part) ?? HERE, move));
    stage.parts.forEach((part, order) => {
      const place = places.get(part.id) ?? HERE;
      if (!place.shown || told.has(part.id)) return;
      const over = stage.parts.slice(order + 1).find((other) => {
        const its = places.get(other.id) ?? HERE;
        if (!('is' in other) || PIECES[other.is].open === true || !its.shown) return false;
        return shareUnder(boundsAt(part, place), boundsAt(other, its)) > COVERED;
      });
      if (over === undefined) return;
      told.add(part.id);
      faults
        .at('beats', index)
        .add(`"${part.id}" lies wholly behind "${over.id}" and cannot be seen: list it after "${over.id}", or move it`);
    });
  });
}
