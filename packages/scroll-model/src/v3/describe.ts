import { flowEnds, linkName, messageName } from './newer-kinds.js';
import { isSketch, orderedItems, revealCount } from './picture-rules.js';
import type { Picture, PictureOfKind, PictureState } from './pictures.js';

/** The most characters the text version of a picture may have: a screen reader's patience, and the room of a cover's alt text. */
export const DESCRIPTION_MAX_CHARS = 600;

/** What a reader is told about a part that stands out: its name, and the note to read after it. */
interface NamedPart {
  readonly label: string;
  readonly note?: string | undefined;
}

/** Ends a sentence with a full stop unless it already ends with one (or with a closing quote or bracket after one). */
const withStop = (text: string): string => (/[.!?…]["”’)]?$/u.test(text) ? text : `${text}.`);

const countOf = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** Names in a sentence: "A and B", "A, B and C". Each keeps its own capitals. */
const andList = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;

/** A figure with its unit: a unit that opens with a letter stands apart ("12 hours"), a sign sticks ("93.6%"). */
const figureWithUnit = (value: string, unit: string | undefined): string =>
  unit === undefined ? value : /^\p{L}/u.test(unit) ? `${value} ${unit}` : `${value}${unit}`;

/** How many of a picture's reveal-counted things the state draws. */
function drawnCount(picture: Picture, state: PictureState): number {
  const total = revealCount(picture);
  return state.upTo === undefined ? total : Math.min(total, state.upTo);
}

function statementSentences(picture: PictureOfKind<'statement'>): string[] {
  const body = picture.statement;
  switch (body.form) {
    case 'number':
      return [withStop(`${body.label}: ${body.value}`)];
    case 'quote': {
      const cite = [body.who, body.work, body.year].filter((part) => part !== undefined).join(', ');
      return [withStop(`“${body.text}” — ${cite}`)];
    }
    case 'list':
      return [withStop(`The list: ${body.items.map((item) => item.label).join(', ')}`)];
  }
}

function flowSentences(picture: PictureOfKind<'flow'>, state: PictureState): string[] {
  const steps = picture.steps.slice(0, drawnCount(picture, state));
  return [withStop(`In order: ${steps.map((step) => step.label).join('; ')}`)];
}

function cycleSentences(picture: PictureOfKind<'cycle'>, state: PictureState): string[] {
  const count = drawnCount(picture, state);
  const labels = picture.items.slice(0, count).map((item) => item.label);
  // The ring only closes once every item is drawn; before that the last drawn one leads nowhere yet.
  const closed = count === picture.items.length ? `; and back to ${labels[0] ?? ''}` : '';
  const lead = picture.centre === undefined ? 'In a ring' : `Around ${picture.centre.label}`;
  return [withStop(`${lead}, in order: ${labels.join('; ')}${closed}`)];
}

function gridSentences(picture: PictureOfKind<'grid'>, state: PictureState): string[] {
  return picture.rows.slice(0, drawnCount(picture, state)).map((row) => {
    const cells = picture.columns.flatMap((column) =>
      picture.cells
        .filter((cell) => cell.row === row.id && cell.column === column.id)
        .map((cell) => `${column.label} ${cell.text}`),
    );
    return withStop(`${row.label}: ${cells.length === 0 ? 'nothing' : cells.join('; ')}`);
  });
}

function chartSentences(picture: PictureOfKind<'chart'>, state: PictureState): string[] {
  const points = picture.points.slice(0, drawnCount(picture, state));
  const drawn = new Map(points.map((point) => [point.id, point.label]));
  // The picture may print no numbers, but the words always do: they are the accessible equivalent.
  return [
    picture.form === 'bars' ? 'Bar chart.' : 'Line chart.',
    ...points.map((point) => withStop(`${point.label}: ${figureWithUnit(point.value, picture.unit)}`)),
    ...picture.marks.flatMap((mark) => {
      const pointLabel = drawn.get(mark.point);
      return pointLabel === undefined ? [] : [withStop(`Marked: ${pointLabel}, ${mark.label}`)];
    }),
  ];
}

/** The tallies a plan has drawn at a state: those with no step, or arriving at or before it. */
function talliesDrawn(picture: PictureOfKind<'plan'>, state: PictureState): PictureOfKind<'plan'>['tallies'] {
  return picture.tallies.filter(
    (tally) => tally.step === undefined || state.step === undefined || tally.step <= state.step,
  );
}

/**
 * Where the drawn marks gather: the place most of them are nearest to (ties to the earlier place). A mark stands for
 * what the caption or the text says it stands for, so the words never give a count of marks as if it were a figure.
 */
function busiestPlace(picture: PictureOfKind<'plan'>, tallies: PictureOfKind<'plan'>['tallies']): string | undefined {
  const near = new Map<string, number>();
  for (const tally of tallies) {
    let best: { id: string; distance: number } | undefined;
    for (const place of picture.places) {
      const distance = Math.hypot(place.at.column - tally.at.column, place.at.row - tally.at.row);
      if (best === undefined || distance < best.distance) best = { id: place.id, distance };
    }
    if (best !== undefined) near.set(best.id, (near.get(best.id) ?? 0) + tally.count);
  }
  let busiest: { id: string; marks: number } | undefined;
  for (const place of picture.places) {
    const marks = near.get(place.id) ?? 0;
    if (marks > 0 && (busiest === undefined || marks > busiest.marks)) busiest = { id: place.id, marks };
  }
  return busiest === undefined ? undefined : picture.places.find((place) => place.id === busiest.id)?.label;
}

function planSentences(picture: PictureOfKind<'plan'>, state: PictureState): string[] {
  const placeLabel = (id: string): string => picture.places.find((place) => place.id === id)?.label ?? id;
  const namedWays = picture.ways.flatMap((way) => (way.label === undefined ? [] : [way.label]));
  const unnamedWays = picture.ways.length - namedWays.length;
  const wayNames = [...namedWays, ...(unnamedWays > 0 ? [`${countOf(unnamedWays, 'way')} without a name`] : [])];
  const stepLabel = state.step === undefined ? undefined : (picture.steps?.[state.step] ?? `step ${state.step + 1}`);
  const drawn = talliesDrawn(picture, state);
  const gathered = busiestPlace(picture, drawn);
  const marksSentence =
    drawn.length === 0
      ? 'No marks yet'
      : gathered === undefined
        ? 'Marks are drawn'
        : `Marks gather nearest to: ${gathered}`;
  const region = picture.regions.find((candidate) => candidate.id === state.region);
  const others = region?.among.filter((id) => id !== region.nearest).map(placeLabel) ?? [];
  // Labels keep their own capitals, so none is set in the middle of a sentence: each follows a colon or a semicolon.
  return [
    withStop(`Places: ${picture.places.map((place) => place.label).join(', ')}`),
    ...(wayNames.length === 0 ? [] : [withStop(`Ways: ${wayNames.join(', ')}`)]),
    ...(picture.tallies.length === 0
      ? []
      : [withStop(stepLabel === undefined ? marksSentence : `By ${stepLabel}. ${marksSentence}`)]),
    ...(region === undefined
      ? []
      : [
          withStop(`Shaded: ${region.label}, the part nearer to one place than to the others`),
          withStop(`The place: ${placeLabel(region.nearest)}`),
          withStop(`The others: ${others.join('; ')}`),
        ]),
    ...picture.routes.map((route) =>
      withStop(
        `A route, in order: ${placeLabel(route.from)}; ${placeLabel(route.to)}${route.label === undefined ? '' : ` (${route.label})`}`,
      ),
    ),
  ];
}

const SKETCH = 'A sketch, not to scale.';

/** What each named curve shape is, in the words a reader would use for its outline. */
const SHAPE_WORDS: Readonly<Record<PictureOfKind<'curve'>['curves'][number]['shape'], string>> = {
  line: 'a straight rise',
  flat: 'flat',
  rise: 'a rise that steepens',
  log: 'a rise that flattens out',
  's-curve': 'an S shape',
  hill: 'a hill',
  bowl: 'a bowl',
  fall: 'a fall',
  spike: 'a spike',
};

/** Where a coarse step sits along an axis, in words: the start, the middle or the end. */
const along = (step: number, start: string, end: string): string =>
  step <= 3 ? start : step >= 7 ? end : 'the middle';

/** A place on the plate from two coarse steps, "the top left" or "the middle". */
function placeWords(at: { readonly x: number; readonly y: number }): string {
  const across = along(at.x, 'left', 'right');
  const up = along(at.y, 'bottom', 'top');
  if (across === 'the middle' && up === 'the middle') return 'the middle';
  if (across === 'the middle') return `the ${up}`;
  if (up === 'the middle') return `the ${across}`;
  return `the ${up} ${across}`;
}

function curveSentences(picture: PictureOfKind<'curve'>, state: PictureState): string[] {
  const items = picture.items.slice(0, drawnCount(picture, state));
  const shown = new Set(items.map((item) => item.id));
  const shape = (curve: PictureOfKind<'curve'>['curves'][number]): string =>
    curve.label === undefined ? SHAPE_WORDS[curve.shape] : `${curve.label}, ${SHAPE_WORDS[curve.shape]}`;
  const [only] = picture.curves;
  const lead =
    picture.curves.length === 1 && only !== undefined
      ? `A curve of ${picture.y.label} against ${picture.x.label}, ${SHAPE_WORDS[only.shape]}.`
      : `Curves of ${picture.y.label} against ${picture.x.label}: ${picture.curves.map(shape).join('; ')}.`;
  const marked = items.map((item) => {
    const how =
      item.at !== undefined
        ? ''
        : item.span !== undefined
          ? ', a stretch'
          : `, in ${countOf(item.hops?.length ?? 0, 'step')}`;
    return `${item.label}${how}`;
  });
  const lines = picture.lines.filter((line) => line.with === undefined || shown.has(line.with));
  return [
    lead,
    ...(marked.length === 0 ? [] : [withStop(`Marked: ${marked.join('; ')}`)]),
    ...(lines.length === 0
      ? []
      : [withStop(`${lines.length === 1 ? 'A line' : 'Lines'}: ${lines.map((line) => line.label).join('; ')}`)]),
    SKETCH,
  ];
}

/** What a scatter's group is called: its own label, else the item that picks it out, else its number. */
function groupNames(picture: PictureOfKind<'scatter'>): ReadonlyMap<string, string> {
  return new Map(
    picture.groups.map((group, index) => [
      group.id,
      group.label ?? picture.items.find((item) => item.group === group.id)?.label ?? `group ${index + 1}`,
    ]),
  );
}

function scatterSentences(picture: PictureOfKind<'scatter'>, state: PictureState): string[] {
  const items = picture.items.slice(0, drawnCount(picture, state));
  const groupLabel = groupNames(picture);
  const axis = (name: string, axisOf: PictureOfKind<'scatter'>['x']): string =>
    axisOf.low !== undefined && axisOf.high !== undefined ? `${name}, from ${axisOf.low} to ${axisOf.high}` : name;
  const groups = picture.groups.map((group) => {
    const lean = group.lean === undefined || group.lean === 'flat' ? '' : `, ${group.lean}`;
    const bend = group.bend === undefined || group.bend === 'none' ? '' : `, bent like a ${group.bend}`;
    return `${groupLabel.get(group.id) ?? 'a group'}: a ${group.extent} ${group.form} in ${placeWords(group.at)}${lean}${bend}`;
  });
  const marked = items.map((item) => {
    if (item.group !== undefined) return item.label;
    if (item.fit !== undefined)
      return `${item.label}, a ${item.fit.form === 'through' ? 'line through every point' : `${item.fit.form} line`} over ${groupLabel.get(item.fit.group) ?? 'a cloud'}`;
    return `${item.label}, one point that moves in ${countOf(item.path?.length ?? 0, 'step')}`;
  });
  return [
    withStop(`A scatter of ${axis(picture.y.label, picture.y)} against ${axis(picture.x.label, picture.x)}`),
    withStop(`Groups: ${groups.join('; ')}`),
    ...(marked.length === 0 ? [] : [withStop(`Marked: ${marked.join('; ')}`)]),
    SKETCH,
  ];
}

const LENGTH_WORDS = { moment: 'a moment', short: 'short', medium: 'medium', long: 'long' } as const;

function timelineSentences(picture: PictureOfKind<'timeline'>, state: PictureState): string[] {
  const items = picture.items.slice(0, drawnCount(picture, state));
  const dated = picture.axis?.from !== undefined && picture.axis.to !== undefined;
  const entries = items.map((item) => {
    const when =
      item.when ??
      (item.at === undefined ? undefined : item.until === undefined ? item.at : `${item.at} to ${item.until}`);
    const length = item.length === undefined ? undefined : LENGTH_WORDS[item.length];
    const extra = [when, length].filter((part) => part !== undefined).join(', ');
    return extra === '' ? item.label : `${item.label} (${extra})`;
  });
  const what = picture.axis?.label === undefined ? 'time' : picture.axis.label;
  return [
    withStop(`A timeline of ${what}, from top to bottom`),
    withStop(`In order: ${entries.join('; ')}`),
    ...(dated && picture.axis?.from !== undefined && picture.axis.to !== undefined
      ? [withStop(`It runs from ${picture.axis.from} to ${picture.axis.to}`)]
      : []),
    ...(isSketch(picture) ? [SKETCH] : []),
  ];
}

/** The nodes a links picture has inked at a state: every one in a sentence, else those held from the start or touched by a drawn link. */
function inkedNodes(picture: PictureOfKind<'links'>, count: number): PictureOfKind<'links'>['nodes'] {
  if (picture.layout === 'sentence') return picture.nodes;
  const touched = new Set(picture.links.slice(0, count).flatMap((link) => [link.from, link.to]));
  return picture.nodes.filter((node) => node.always === true || touched.has(node.id));
}

function linkEntry(picture: PictureOfKind<'links'>, link: PictureOfKind<'links'>['links'][number]): string {
  const extras = [...new Set([link.weight, link.value, link.label].filter((part) => part !== undefined))].join(', ');
  return extras === '' ? linkName(picture, link) : `${linkName(picture, link)} (${extras})`;
}

function linksSentences(picture: PictureOfKind<'links'>, state: PictureState): string[] {
  const count = drawnCount(picture, state);
  const nodes = inkedNodes(picture, count);
  const links = picture.links.slice(0, count);
  const how = picture.directed === true ? 'each from the first to the second' : 'each joining two';
  return [
    ...(nodes.length === 0 ? [] : [withStop(`Joined: ${nodes.map((node) => node.label).join(', ')}`)]),
    ...(links.length === 0
      ? []
      : [withStop(`Links, ${how}: ${links.map((link) => linkEntry(picture, link)).join('; ')}`)]),
  ];
}

/** The name of a grid row or column of slots: its label, else its number. A row may open a sentence, so its number has a capital; a column's follows a row's name. */
const gridRowName = (picture: PictureOfKind<'slots'>, row: number): string =>
  picture.rowLabels?.[row] ?? `Row ${row + 1}`;
const gridColumnName = (picture: PictureOfKind<'slots'>, column: number): string =>
  picture.colLabels?.[column] ?? `column ${column + 1}`;

const LEVEL_WORDS = ['empty', 'a little', 'some', 'a lot', 'full'] as const;

/** The frame a grid of slots shows at a state: the one `upTo` names, or the last when it names none. */
const gridFrameIndex = (picture: PictureOfKind<'slots'>, state: PictureState): number =>
  Math.max(0, drawnCount(picture, state) - 1);

function slotsSentences(picture: PictureOfKind<'slots'>, state: PictureState): string[] {
  if (picture.layout === 'stack') {
    const frames = picture.frames.slice(0, drawnCount(picture, state));
    return [
      withStop(`Rows of cells, one under another, as it changes`),
      ...frames.map((frame) =>
        withStop(`${frame.label}: ${frame.cells.map((cell) => cell.value ?? 'empty').join(' ')}`),
      ),
    ];
  }
  const frame = picture.frames[gridFrameIndex(picture, state)];
  if (frame === undefined) return [];
  const columns = picture.columns ?? 1;
  const rowCount = Math.ceil(frame.cells.length / columns);
  const rowName = (row: number): string => gridRowName(picture, row);
  const colName = (column: number): string => gridColumnName(picture, column);
  const rows = Array.from({ length: rowCount }, (_, row) => {
    const cells = frame.cells.slice(row * columns, (row + 1) * columns).map((cell, column) => {
      const text = cell.value ?? (cell.level === undefined ? 'empty' : LEVEL_WORDS[cell.level]);
      return `${colName(column)} ${text}`;
    });
    return withStop(`${rowName(row)}: ${cells.join('; ')}`);
  });
  const titles =
    picture.rowTitle !== undefined && picture.colTitle !== undefined
      ? [withStop(`A table: ${picture.rowTitle} down, ${picture.colTitle} across`)]
      : [];
  return [...titles, withStop(`The table shows: ${frame.label}`), ...rows, ...(isSketch(picture) ? [SKETCH] : [])];
}

function exchangeSentences(picture: PictureOfKind<'exchange'>, state: PictureState): string[] {
  const messages = picture.messages.slice(0, drawnCount(picture, state));
  const party = new Map(picture.parties.map((each) => [each.id, each.label]));
  const parties = picture.parties.map((each) => {
    const role = each.role === undefined ? '' : ` (${each.role === 'attacker' ? 'an attacker' : 'an eavesdropper'})`;
    return `${each.label}${role}`;
  });
  const entries = messages.map((message) => {
    const extras = [
      message.both === true ? 'both ways' : undefined,
      message.locked === true ? 'sealed' : undefined,
      message.eye === undefined
        ? undefined
        : `${picture.parties.find((each) => each.role !== undefined)?.label ?? 'the watcher'} ${message.eye === 'reads' ? 'can read it' : 'cannot read it'}`,
      message.stopAt === undefined ? undefined : `stopped at ${party.get(message.stopAt) ?? message.stopAt}`,
    ].filter((part) => part !== undefined);
    const name = messageName(picture, message);
    return extras.length === 0 ? name : `${name} (${extras.join(', ')})`;
  });
  return [
    withStop(`Between ${andList(parties)}`),
    ...(entries.length === 0 ? [] : [withStop(`In order: ${entries.join('; ')}`)]),
  ];
}

const SIZE_WORDS = ['a trickle', 'small', 'medium', 'large', 'the largest'] as const;

function amountsSentences(picture: PictureOfKind<'amounts'>, state: PictureState): string[] {
  const flows = picture.flows.slice(0, drawnCount(picture, state));
  const entries = flows.map((flow) => {
    const name = flow.label === undefined ? flowEnds(picture, flow) : `${flow.label}, ${flowEnds(picture, flow)}`;
    const amount =
      flow.value !== undefined
        ? figureWithUnit(flow.value, picture.unit)
        : flow.size === undefined
          ? undefined
          : SIZE_WORDS[flow.size - 1];
    return amount === undefined ? name : `${name} (${amount})`;
  });
  return [
    withStop(`Amounts moving between: ${picture.nodes.map((node) => node.label).join(', ')}`),
    ...(entries.length === 0 ? [] : [withStop(`Flows: ${entries.join('; ')}`)]),
    ...(isSketch(picture) ? [SKETCH] : []),
  ];
}

function statementParts(picture: PictureOfKind<'statement'>): ReadonlyMap<string, NamedPart> {
  const body = picture.statement;
  switch (body.form) {
    case 'number':
      return new Map([['value', { label: body.label }]]);
    case 'quote':
      return new Map([['quote', { label: 'the quotation' }]]);
    case 'list':
      return new Map(body.items.map((item) => [item.id, item]));
  }
}

/** The parts of a picture the state draws, by id: what a lit id can name. Mirrors `partIds`, less what is still waiting. */
function drawnParts(picture: Picture, state: PictureState): ReadonlyMap<string, NamedPart> {
  const count = drawnCount(picture, state);
  switch (picture.kind) {
    case 'statement':
      return statementParts(picture);
    case 'flow':
      return new Map(picture.steps.slice(0, count).map((step) => [step.id, step]));
    case 'cycle':
      return new Map([
        ...(picture.centre === undefined ? [] : [[picture.centre.id, picture.centre] as const]),
        ...picture.items.slice(0, count).map((item) => [item.id, item] as const),
      ]);
    case 'grid': {
      const rows = picture.rows.slice(0, count);
      const rowLabel = new Map(rows.map((row) => [row.id, row.label]));
      const columnLabel = new Map(picture.columns.map((column) => [column.id, column.label]));
      return new Map<string, NamedPart>([
        ...rows.map((row) => [row.id, row] as const),
        ...picture.columns.map((column) => [column.id, column] as const),
        ...picture.cells.flatMap((cell) => {
          const row = rowLabel.get(cell.row);
          return row === undefined
            ? []
            : [
                [
                  cell.id,
                  { label: `${row}, ${columnLabel.get(cell.column) ?? cell.column}`, note: cell.note },
                ] as const,
              ];
        }),
      ]);
    }
    case 'chart':
      return new Map(picture.points.slice(0, count).map((point) => [point.id, point]));
    case 'plan':
      return new Map<string, NamedPart>([
        ...picture.ways.map((way) => [way.id, { label: way.label ?? 'a way' }] as const),
        ...picture.places.map((place) => [place.id, place] as const),
        ...picture.regions.map((region) => [region.id, region] as const),
        ...picture.routes.map((route) => [route.id, { label: route.label ?? 'a route' }] as const),
      ]);
    case 'curve':
      return new Map<string, NamedPart>([
        ...picture.items.slice(0, count).map((item) => [item.id, item] as const),
        ...picture.curves.map((curve) => [curve.id, { label: curve.label ?? 'the curve' }] as const),
        ...picture.lines.map((line) => [line.id, { label: line.label }] as const),
      ]);
    case 'scatter':
      return new Map<string, NamedPart>([
        ...picture.items.slice(0, count).map((item) => [item.id, item] as const),
        ...picture.groups.map(
          (group) => [group.id, { label: groupNames(picture).get(group.id) ?? 'a group' }] as const,
        ),
      ]);
    case 'timeline':
      return new Map(picture.items.slice(0, count).map((item) => [item.id, item]));
    case 'links':
      return new Map<string, NamedPart>([
        ...inkedNodes(picture, count).map((node) => [node.id, node] as const),
        ...orderedItems(picture)
          .slice(0, count)
          .map((link) => [link.id, link] as const),
      ]);
    case 'slots': {
      const shown = orderedItems(picture).slice(0, count);
      const columns = picture.columns ?? 1;
      const cells = picture.frames.slice(0, count).flatMap((frame) =>
        frame.cells.flatMap((cell, position) => {
          if (cell.id === undefined) return [];
          // A grid's cell is a place in the table; a stack's is the value it holds.
          const place = `${gridRowName(picture, Math.floor(position / columns))}, ${gridColumnName(picture, position % columns)}`;
          const label = picture.layout === 'grid' ? place : (cell.value ?? 'an empty cell');
          return [[cell.id, { label }] as const];
        }),
      );
      return new Map<string, NamedPart>([...shown.map((frame) => [frame.id, frame] as const), ...cells]);
    }
    case 'exchange':
      return new Map<string, NamedPart>([
        ...picture.parties.map((party) => [party.id, party] as const),
        ...orderedItems(picture)
          .slice(0, count)
          .map((message) => [message.id, message] as const),
      ]);
    case 'amounts':
      return new Map<string, NamedPart>([
        ...picture.nodes.map((node) => [node.id, node] as const),
        ...orderedItems(picture)
          .slice(0, count)
          .map((flow) => [flow.id, flow] as const),
      ]);
  }
}

/** The sentences for what stands out: the names first, then the note of each that has one. */
function litSentences(picture: Picture, state: PictureState): string[] {
  const parts = drawnParts(picture, state);
  const lit = (state.lit ?? []).flatMap((id) => {
    const part = parts.get(id);
    return part === undefined ? [] : [part];
  });
  if (lit.length === 0) return [];
  const notes = lit.flatMap((part) =>
    part.note === undefined ? [] : [withStop(lit.length === 1 ? part.note : `${part.label}: ${part.note}`)],
  );
  return [withStop(`Standing out: ${lit.map((part) => part.label).join(', ')}`), ...notes];
}

function bodySentences(picture: Picture, state: PictureState): string[] {
  switch (picture.kind) {
    case 'statement':
      return statementSentences(picture);
    case 'flow':
      return flowSentences(picture, state);
    case 'cycle':
      return cycleSentences(picture, state);
    case 'grid':
      return gridSentences(picture, state);
    case 'chart':
      return chartSentences(picture, state);
    case 'plan':
      return planSentences(picture, state);
    case 'curve':
      return curveSentences(picture, state);
    case 'scatter':
      return scatterSentences(picture, state);
    case 'timeline':
      return timelineSentences(picture, state);
    case 'links':
      return linksSentences(picture, state);
    case 'slots':
      return slotsSentences(picture, state);
    case 'exchange':
      return exchangeSentences(picture, state);
    case 'amounts':
      return amountsSentences(picture, state);
  }
}

/** Joins sentences, and when they pass the bound keeps whole sentences from the start and ends with an ellipsis. */
function fitSentences(sentences: readonly string[]): string {
  const whole = sentences.join(' ');
  if (whole.length <= DESCRIPTION_MAX_CHARS) return whole;
  const budget = DESCRIPTION_MAX_CHARS - 1;
  const kept: string[] = [];
  let length = 0;
  for (const sentence of sentences) {
    const next = length + (kept.length === 0 ? 0 : 1) + sentence.length;
    if (next > budget) break;
    kept.push(sentence);
    length = next;
  }
  const text = kept.length === 0 ? (sentences[0] ?? '').slice(0, budget) : kept.join(' ');
  return `${text.endsWith('.') ? text.slice(0, -1) : text}…`;
}

/**
 * The text version of a picture in a state: plain sentences derived from the picture's data alone, never from a
 * document's prose. It is what a screen reader hears, what the Text chip shows and a cover's alt text, so it says only
 * what the state draws (items still waiting are left out), names what stands out, and states every value even when the
 * picture prints none. It starts with the title, ends with the caption when there is one, is pure and carries no
 * locale-dependent formatting. A text longer than {@link DESCRIPTION_MAX_CHARS} is cut at a sentence boundary and ends
 * with an ellipsis.
 *
 * @param picture a picture as the document declares it
 * @param state the state a beat shows it in; an empty state shows the whole picture
 */
export function describePicture(picture: Picture, state: PictureState): string {
  return fitSentences([
    withStop(picture.title),
    // What stands out comes before the rest, so a text cut at its bound still says what this state is about.
    ...litSentences(picture, state),
    ...bodySentences(picture, state),
    ...(picture.caption === undefined ? [] : [withStop(picture.caption)]),
  ]);
}
