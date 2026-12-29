import { misfitsInRow } from '@knowscroll/scroll-model/admission';
import type { ThingName } from '@knowscroll/scroll-model/stage';

/**
 * Which things stand where in one picture, when the reply names them in the wrong places: two that meet without a left and a right, a wide
 * view that lists nothing, one that comes from nobody. What it can only mean is what it becomes.
 */
type Json = unknown;
type Fields = Readonly<Record<string, Json>>;

/** What each shot is about, in the order in which a reader sees it. */
const SLOTS: Readonly<Record<string, readonly string[]>> = {
  alone: ['main'],
  close: ['main'],
  many: ['main'],
  'in-hand': ['main'],
  meet: ['left', 'right'],
  approach: ['main', 'from'],
  beside: ['main', 'small'],
};
const WIDE = 5;
const VIEWS: Readonly<Record<string, number>> = { wide: WIDE, 'line-up': 6 };
const EVERY_SLOT = ['main', 'left', 'right', 'from', 'small'] as const;

const isId = (value: Json): value is string => typeof value === 'string';
const listed = (value: Json): readonly string[] => (Array.isArray(value) ? value.filter(isId) : []);
const withoutThings = (beat: Fields): Fields =>
  Object.fromEntries(
    Object.entries(beat).filter(
      ([key]) => key !== 'things' && key !== 'part' && !EVERY_SLOT.some((slot) => slot === key),
    ),
  );

function tidyView(beat: Fields, most: number, onStage: readonly string[]): Fields {
  if (beat.things !== undefined && listed(beat.things).length !== 1) return beat;
  const named = [...new Set([...listed(beat.things), ...EVERY_SLOT.map((slot) => beat[slot]).filter(isId)])];
  const [only] = named;
  const inView = named.length >= 2 || onStage.length > most ? named : onStage;
  if (inView.length >= 2) return { ...withoutThings(beat), things: inView };
  return only === undefined && inView.length === 0
    ? beat
    : { ...withoutThings(beat), shot: 'alone', main: only ?? inView[0] };
}

/** Fills the empty places of a shot with what the reply names elsewhere. One thing that nothing stands beside is shown alone. */
function tidySlots(beat: Fields, slots: readonly string[]): Fields {
  if (slots.every((slot) => isId(beat[slot]))) return beat;
  const spare = [
    ...EVERY_SLOT.filter((slot) => !slots.includes(slot)).map((slot) => beat[slot]),
    ...listed(beat.things),
  ].filter(isId);
  const filled = slots.map((slot) => (isId(beat[slot]) ? beat[slot] : spare.shift()));
  const named = filled.filter(isId);
  const [only] = named;
  if (only === undefined) return beat;
  if (named.length < slots.length) return { ...withoutThings(beat), shot: 'alone', main: only };
  return { ...withoutThings(beat), ...Object.fromEntries(slots.map((slot, index) => [slot, filled[index]])) };
}

/**
 * In a line-up each thing is drawn as large as the next. When that would give one of them the wrong size, what was meant is the wide view
 * of the same row, where each has its own. A row that is too long for that view is for the writer to change.
 */
function lined(beat: Fields, onStage: OnStage): Fields {
  if (beat.shot !== 'line-up') return beat;
  const row = listed(beat.things);
  const names = row.map((id) => onStage.get(id)).filter((name) => name !== undefined);
  return row.length <= WIDE && misfitsInRow(names).size > 0 ? { ...beat, shot: 'wide' } : beat;
}

/** The things of a stage by their ids, with what they are in the library. A drawing of the story's own is nothing in the library. */
export type OnStage = ReadonlyMap<string, ThingName | undefined>;

/** `onStage` is for a view that does not say which things it shows, or that would show them in the wrong size. */
export function tidyShot(beat: Fields, onStage: OnStage): Fields {
  if (!isId(beat.shot)) return beat;
  const most = VIEWS[beat.shot];
  if (most !== undefined) return lined(tidyView(beat, most, [...onStage.keys()]), onStage);
  const slots = SLOTS[beat.shot];
  return slots === undefined ? beat : tidySlots(beat, slots);
}
