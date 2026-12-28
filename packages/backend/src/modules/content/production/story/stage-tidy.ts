/**
 * Reads a slip that can only mean one thing as that thing: a line without a width, "left 20" for "right -20", a wide view that does not
 * list what the stage holds. Asking a model to put such a slip right costs its one repair, which the real mistakes need.
 */
type Json = unknown;
type Fields = Readonly<Record<string, Json>>;

const isFields = (value: Json): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: Json): readonly Json[] => (Array.isArray(value) ? value : []);
const without = (fields: Fields, ...keys: readonly string[]): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !keys.includes(key)));

/** How thick a stroke is when nothing is said, on the sheet of 100. */
const USUAL_WIDTH: Readonly<Record<string, number>> = { line: 2, ring: 3, bar: 4 };

function tidyStroke(stroke: Json): Json {
  if (!isFields(stroke)) return stroke;
  const width = USUAL_WIDTH[String(stroke.draw)];
  const known = without(stroke, 'hidden');
  return width === undefined || known.width !== undefined ? known : { ...known, width };
}

function tidyPart(part: Json): Json {
  if (!isFields(part)) return part;
  const strokes = listOf(part.strokes);
  const allHidden = strokes.length > 0 && strokes.every((stroke) => isFields(stroke) && stroke.hidden === true);
  return { ...part, strokes: strokes.map(tidyStroke), ...(allHidden ? { hidden: true } : {}) };
}

/** The way along one axis, from whichever of its two names was used. */
const along = (move: Fields, forward: string, back: string): Json => {
  if (move[forward] !== undefined) return move[forward];
  return typeof move[back] === 'number' ? -move[back] : 0;
};

function tidyMove(move: Json): Json {
  if (!isFields(move)) return move;
  const { part, points, degrees } = move;
  switch (move.do) {
    case 'slide':
      return { do: 'slide', part, right: along(move, 'right', 'left'), down: along(move, 'down', 'up') };
    case 'turn':
      return { do: 'turn', part, degrees };
    case 'bend':
      return { do: 'bend', part, points };
    case 'show':
    case 'hide':
      return { do: move.do, part };
    default:
      return move;
  }
}

const MOST_IN_VIEW = { wide: 5, 'line-up': 6 } as const;

function tidySceneBeat(beat: Json, things: readonly string[]): Json {
  if (!isFields(beat) || (beat.shot !== 'wide' && beat.shot !== 'line-up') || beat.things !== undefined) return beat;
  const named = [beat.main, beat.small, beat.left, beat.right, beat.from].filter((each) => typeof each === 'string');
  const inView = named.length >= 2 ? named : things;
  return inView.length <= MOST_IN_VIEW[beat.shot]
    ? { ...without(beat, 'main', 'small', 'left', 'right', 'from'), things: inView }
    : beat;
}

export function tidyStage(stage: Json): Json {
  if (!isFields(stage)) return stage;
  if (stage.kind === 'scene') {
    const things = isFields(stage.things) ? Object.keys(stage.things) : [];
    return { ...stage, beats: listOf(stage.beats).map((beat) => tidySceneBeat(beat, things)) };
  }
  if (stage.kind !== 'bench') return stage;
  return {
    ...stage,
    parts: listOf(stage.parts).map(tidyPart),
    beats: listOf(stage.beats).map((beat) =>
      isFields(beat) && beat.moves !== undefined ? { ...beat, moves: listOf(beat.moves).map(tidyMove) } : beat,
    ),
  };
}
