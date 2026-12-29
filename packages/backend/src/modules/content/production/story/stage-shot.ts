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
const VIEWS: Readonly<Record<string, number>> = { wide: 5, 'line-up': 6 };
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

/** In a line-up each thing is drawn as large as the next, which makes dwarfs of a crowd: with one in it, it is the wide view of the same row. */
const lined = (beat: Fields, crowds: readonly string[]): Fields =>
  beat.shot === 'line-up' && listed(beat.things).some((id) => crowds.includes(id)) ? { ...beat, shot: 'wide' } : beat;

/** `onStage` are the things of the stage, for a view that does not say which of them it shows, and `crowds` those of them that are many people. */
export function tidyShot(beat: Fields, onStage: readonly string[], crowds: readonly string[] = []): Fields {
  if (!isId(beat.shot)) return beat;
  const most = VIEWS[beat.shot];
  if (most !== undefined) return lined(tidyView(beat, most, onStage), crowds);
  const slots = SLOTS[beat.shot];
  return slots === undefined ? beat : tidySlots(beat, slots);
}
