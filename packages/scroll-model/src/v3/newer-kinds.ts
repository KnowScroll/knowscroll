import type { IssueV3 } from './issues.js';
import {
  AMOUNTS_MAX_LEVELS,
  figureValue,
  LINKS_MAX_GROUPS,
  SCATTER_MAX_POINTS,
  type PictureItemView,
  type PictureOfKind,
} from './pictures.js';

/**
 * The rules of the seven kinds added after the first six (`curve`, `scatter`, `timeline`, `links`, `slots`, `exchange`,
 * `amounts`; #895, D-476): the items a state walks, the ids a phrase may name, and whether the data hangs together. Kept
 * apart from `picture-rules.ts`, which calls these for each kind, so the file of the first six stays what it was. Pure.
 *
 * Every finding is `picture_ref_unknown` (an id that names nothing), `picture_ids_duplicate`, `picture_value_invalid` (a
 * value out of range or out of order) or `picture_form_invalid` (a combination of fields the kind does not allow), at the
 * path of the field at fault.
 */

/** The first of each id, in order: a grid cell id names one place in every frame. */
const firstOf = (ids: readonly string[]): string[] => [...new Set(ids)];

// ---------------------------------------------------------------------------------------------------------------------
// The items `upTo` walks, with a readable label for each.
// ---------------------------------------------------------------------------------------------------------------------

/** A link as words: "A to B". An undirected link reads the same, since a reader needs two names to find it. */
export function linkName(picture: PictureOfKind<'links'>, link: PictureOfKind<'links'>['links'][number]): string {
  const label = new Map(picture.nodes.map((node) => [node.id, node.label]));
  return `${label.get(link.from) ?? link.from} to ${label.get(link.to) ?? link.to}`;
}

/** A message as words: "Client to Server: Hello". */
export function messageName(
  picture: PictureOfKind<'exchange'>,
  message: PictureOfKind<'exchange'>['messages'][number],
): string {
  const label = new Map(picture.parties.map((party) => [party.id, party.label]));
  return `${label.get(message.from) ?? message.from} to ${label.get(message.to) ?? message.to}: ${message.label}`;
}

/** Where a flow goes, as words: "A to B", "out of A" (it leaves the picture) or "into B" (it enters). */
export function flowEnds(picture: PictureOfKind<'amounts'>, flow: PictureOfKind<'amounts'>['flows'][number]): string {
  const label = new Map(picture.nodes.map((node) => [node.id, node.label]));
  const from = flow.from === undefined ? undefined : (label.get(flow.from) ?? flow.from);
  const to = flow.to === undefined ? undefined : (label.get(flow.to) ?? flow.to);
  if (from !== undefined && to !== undefined) return `${from} to ${to}`;
  if (from !== undefined) return `out of ${from}`;
  return `into ${to ?? ''}`;
}

export function linkItems(picture: PictureOfKind<'links'>): readonly PictureItemView[] {
  return picture.links.map((link) => ({
    id: link.id,
    label: linkName(picture, link),
    note: link.note,
    tone: link.tone,
  }));
}

export function slotItems(picture: PictureOfKind<'slots'>): readonly PictureItemView[] {
  return picture.frames.map((frame) => ({ id: frame.id, label: frame.label, note: frame.note }));
}

export function exchangeItems(picture: PictureOfKind<'exchange'>): readonly PictureItemView[] {
  return picture.messages.map((message) => ({
    id: message.id,
    label: messageName(picture, message),
    note: message.note,
  }));
}

/** What a flow is called in a list when it has no label: "A to B", "Out of A" or "Into B". */
function flowTitle(picture: PictureOfKind<'amounts'>, flow: PictureOfKind<'amounts'>['flows'][number]): string {
  const ends = flowEnds(picture, flow);
  return flow.from !== undefined && flow.to !== undefined ? ends : `${ends.charAt(0).toUpperCase()}${ends.slice(1)}`;
}

export function amountItems(picture: PictureOfKind<'amounts'>): readonly PictureItemView[] {
  return picture.flows.map((flow) => ({
    id: flow.id,
    label: flow.label ?? flowTitle(picture, flow),
    note: flow.note,
    tone: flow.tone,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The ids a linked phrase may name and a state may light.
// ---------------------------------------------------------------------------------------------------------------------

export const curvePartIds = (picture: PictureOfKind<'curve'>): string[] => [
  ...picture.items.map((item) => item.id),
  ...picture.curves.map((curve) => curve.id),
  ...picture.lines.map((line) => line.id),
];

export const scatterPartIds = (picture: PictureOfKind<'scatter'>): string[] => [
  ...picture.items.map((item) => item.id),
  ...picture.groups.map((group) => group.id),
];

export const linksPartIds = (picture: PictureOfKind<'links'>): string[] => [
  ...picture.nodes.map((node) => node.id),
  ...picture.links.map((link) => link.id),
];

/** Frames, then cells. A grid cell id names one place in every frame, so it is listed once however many frames repeat it. */
export function slotsPartIds(picture: PictureOfKind<'slots'>): string[] {
  const cells = picture.frames.flatMap((frame) =>
    frame.cells.flatMap((cell) => (cell.id === undefined ? [] : [cell.id])),
  );
  return [...picture.frames.map((frame) => frame.id), ...(picture.layout === 'grid' ? firstOf(cells) : cells)];
}

export const exchangePartIds = (picture: PictureOfKind<'exchange'>): string[] => [
  ...picture.parties.map((party) => party.id),
  ...picture.messages.map((message) => message.id),
];

export const amountsPartIds = (picture: PictureOfKind<'amounts'>): string[] => [
  ...picture.nodes.map((node) => node.id),
  ...picture.flows.map((flow) => flow.id),
];

// ---------------------------------------------------------------------------------------------------------------------
// Whether the data hangs together.
// ---------------------------------------------------------------------------------------------------------------------

const ref = (path: string): IssueV3 => ({ code: 'picture_ref_unknown', path });
const value = (path: string): IssueV3 => ({ code: 'picture_value_invalid', path });
const form = (path: string): IssueV3 => ({ code: 'picture_form_invalid', path });

/** Where a curve item starts along x, and where it ends. */
function extentOf(item: PictureOfKind<'curve'>['items'][number]): { start: number; end: number } | undefined {
  if (item.at !== undefined) return { start: item.at, end: item.at };
  if (item.span !== undefined) return { start: item.span.from, end: item.span.to };
  if (item.hops !== undefined) return { start: Math.min(...item.hops), end: Math.max(...item.hops) };
  return undefined;
}

export function curveIssues(picture: PictureOfKind<'curve'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const curves = new Set(picture.curves.map((curve) => curve.id));
  const items = new Set(picture.items.map((item) => item.id));
  picture.items.forEach((item, index) => {
    const at = `${path}.items.${index}`;
    if (item.curve !== undefined && !curves.has(item.curve)) issues.push(ref(`${at}.curve`));
    const forms = [item.at, item.span, item.hops].filter((each) => each !== undefined).length;
    if (forms !== 1) issues.push(form(at));
    if (item.span !== undefined && item.span.from >= item.span.to) issues.push(value(`${at}.span`));
  });
  picture.lines.forEach((line, index) => {
    if (line.with !== undefined && !items.has(line.with)) issues.push(ref(`${path}.lines.${index}.with`));
  });
  if (picture.reveal === 'follow') {
    // A curve inked as far as the items reached needs them in the order the curve runs: left to right, per curve.
    const last = new Map<string, number>();
    picture.items.forEach((item, index) => {
      const extent = extentOf(item);
      if (extent === undefined) return;
      const curve = item.curve ?? picture.curves[0]?.id ?? '';
      if (extent.start < (last.get(curve) ?? 0)) issues.push(value(`${path}.items.${index}`));
      last.set(curve, Math.max(last.get(curve) ?? 0, extent.start));
    });
  }
  return issues;
}

export function scatterIssues(picture: PictureOfKind<'scatter'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const groups = new Set(picture.groups.map((group) => group.id));
  picture.items.forEach((item, index) => {
    const at = `${path}.items.${index}`;
    const forms = [item.group, item.fit, item.path].filter((each) => each !== undefined).length;
    if (forms !== 1) issues.push(form(at));
    if (item.group !== undefined && !groups.has(item.group)) issues.push(ref(`${at}.group`));
    if (item.fit !== undefined && !groups.has(item.fit.group)) issues.push(ref(`${at}.fit.group`));
  });
  if (picture.groups.reduce((total, group) => total + group.count, 0) > SCATTER_MAX_POINTS)
    issues.push(value(`${path}.groups`));
  return issues;
}

export function timelineIssues(picture: PictureOfKind<'timeline'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const { from, to } = picture.axis ?? {};
  if ((from === undefined) !== (to === undefined)) issues.push(form(`${path}.axis`));
  if (from === undefined || to === undefined) {
    // Undated: positions are qualitative, so a date or a stretch of dates has nowhere to go.
    picture.items.forEach((item, index) => {
      if (item.at !== undefined) issues.push(form(`${path}.items.${index}.at`));
      if (item.until !== undefined) issues.push(form(`${path}.items.${index}.until`));
    });
    return issues;
  }
  const start = figureValue(from);
  const end = figureValue(to);
  if (start >= end) issues.push(value(`${path}.axis`));
  let previous = Number.NEGATIVE_INFINITY;
  picture.items.forEach((item, index) => {
    const at = `${path}.items.${index}`;
    if (item.length !== undefined) issues.push(form(`${at}.length`));
    if (item.at === undefined) {
      issues.push(form(at));
      return;
    }
    const when = figureValue(item.at);
    if (when < start || when > end || when < previous) issues.push(value(`${at}.at`));
    previous = Math.max(previous, when);
    if (item.until !== undefined) {
      const until = figureValue(item.until);
      if (until <= when || until > end) issues.push(value(`${at}.until`));
    }
  });
  return issues;
}

export function linksIssues(picture: PictureOfKind<'links'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const group = new Map(picture.nodes.map((node) => [node.id, node.group ?? 0]));
  const withValues = picture.links.filter((link) => link.value !== undefined).length;
  picture.links.forEach((link, index) => {
    const at = `${path}.links.${index}`;
    const from = group.get(link.from);
    const to = group.get(link.to);
    if (from === undefined) issues.push(ref(`${at}.from`));
    if (to === undefined) issues.push(ref(`${at}.to`));
    if (link.from === link.to) issues.push(value(at));
    // A layered picture joins one layer to the next, or two nodes of one layer; a link that skips a layer would cross it.
    else if (picture.layout !== 'sentence' && from !== undefined && to !== undefined && Math.abs(from - to) > 1)
      issues.push(value(at));
    if (withValues > 0 && link.value === undefined) issues.push(form(`${at}.value`));
  });
  if (picture.groups !== undefined) {
    const used = Math.max(0, ...picture.nodes.map((node) => node.group ?? 0)) + 1;
    if (picture.layout === 'sentence' || picture.groups.length > Math.min(used, LINKS_MAX_GROUPS))
      issues.push(form(`${path}.groups`));
  }
  return issues;
}

/** The span a cell covers in a stack. */
const spanOf = (cell: { readonly span?: number | undefined }): number => cell.span ?? 1;

export function slotsIssues(picture: PictureOfKind<'slots'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const { frames } = picture;
  if (picture.layout === 'stack') {
    (['columns', 'rowTitle', 'colTitle', 'rowLabels', 'colLabels'] as const).forEach((key) => {
      if (picture[key] !== undefined) issues.push(form(`${path}.${key}`));
    });
    const total = frames[0]?.cells.reduce((sum, cell) => sum + spanOf(cell), 0) ?? 0;
    if (total < 3 || total > 12) issues.push(value(`${path}.frames.0`));
    frames.forEach((frame, index) => {
      if (frame.cells.reduce((sum, cell) => sum + spanOf(cell), 0) !== total)
        issues.push(value(`${path}.frames.${index}`));
      frame.cells.forEach((cell, cellIndex) => {
        if (cell.level !== undefined) issues.push(form(`${path}.frames.${index}.cells.${cellIndex}.level`));
      });
    });
    return issues;
  }
  const columns = picture.columns;
  if (columns === undefined) {
    issues.push(form(`${path}.columns`));
    return issues;
  }
  const count = frames[0]?.cells.length ?? 0;
  const rows = Math.floor(count / columns);
  if (count % columns !== 0 || rows > 6) issues.push(value(`${path}.frames.0`));
  if (picture.rowLabels !== undefined && picture.rowLabels.length !== rows) issues.push(value(`${path}.rowLabels`));
  if (picture.colLabels !== undefined && picture.colLabels.length !== columns) issues.push(value(`${path}.colLabels`));
  const place = new Map<string, number>();
  frames.forEach((frame, index) => {
    if (frame.cells.length !== count) issues.push(value(`${path}.frames.${index}`));
    frame.cells.forEach((cell, position) => {
      const at = `${path}.frames.${index}.cells.${position}`;
      if (cell.span !== undefined) issues.push(form(`${at}.span`));
      if (cell.tone !== undefined) issues.push(form(`${at}.tone`));
      // An id names one place in every frame: it may come again, but never at another position.
      if (cell.id !== undefined) {
        const first = place.get(cell.id);
        if (first === undefined) place.set(cell.id, position);
        else if (first !== position) issues.push({ code: 'picture_ids_duplicate', path: at });
      }
    });
  });
  return issues;
}

export function exchangeIssues(picture: PictureOfKind<'exchange'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const order = new Map(picture.parties.map((party, index) => [party.id, index]));
  const roles = picture.parties.flatMap((party, index) => (party.role === undefined ? [] : [index]));
  roles.forEach((index, position) => {
    // One listener or attacker, and in the middle of three, so every message between the others passes it.
    if (position > 0 || picture.parties.length !== 3 || index !== 1) issues.push(form(`${path}.parties.${index}.role`));
  });
  picture.messages.forEach((message, index) => {
    const at = `${path}.messages.${index}`;
    const from = order.get(message.from);
    const to = order.get(message.to);
    if (from === undefined) issues.push(ref(`${at}.from`));
    if (to === undefined) issues.push(ref(`${at}.to`));
    if (message.from === message.to) issues.push(value(at));
    if (message.eye !== undefined && roles.length === 0) issues.push(form(`${at}.eye`));
    if (message.stopAt === undefined) return;
    const stop = order.get(message.stopAt);
    if (stop === undefined) issues.push(ref(`${at}.stopAt`));
    else if (from !== undefined && to !== undefined && !(stop > Math.min(from, to) && stop < Math.max(from, to)))
      issues.push(value(`${at}.stopAt`));
  });
  return issues;
}

/** The level of each node, top to bottom: one below the lowest node that feeds it. `undefined` when the flows loop. */
function levelsOf(picture: PictureOfKind<'amounts'>): ReadonlyMap<string, number> | undefined {
  const known = new Set(picture.nodes.map((node) => node.id));
  const feeds = picture.flows.flatMap((flow) =>
    flow.back !== true &&
    flow.from !== undefined &&
    flow.to !== undefined &&
    flow.from !== flow.to &&
    known.has(flow.from) &&
    known.has(flow.to)
      ? [{ from: flow.from, to: flow.to }]
      : [],
  );
  const level = new Map<string, number>(picture.nodes.map((node) => [node.id, 0]));
  // Longest path by repeated relaxation: more rounds than nodes can only happen on a loop.
  for (let round = 0; round <= picture.nodes.length; round += 1) {
    let changed = false;
    for (const { from, to } of feeds) {
      const next = (level.get(from) ?? 0) + 1;
      if (next > (level.get(to) ?? 0)) {
        level.set(to, next);
        changed = true;
      }
    }
    if (!changed) return level;
  }
  return undefined;
}

export function amountsIssues(picture: PictureOfKind<'amounts'>, path: string): IssueV3[] {
  const issues: IssueV3[] = [];
  const known = new Set(picture.nodes.map((node) => node.id));
  const valued = picture.flows.filter((flow) => flow.value !== undefined).length;
  const withValues = valued > 0;
  picture.flows.forEach((flow, index) => {
    const at = `${path}.flows.${index}`;
    if (flow.from === undefined && flow.to === undefined) issues.push(form(at));
    if (flow.from !== undefined && !known.has(flow.from)) issues.push(ref(`${at}.from`));
    if (flow.to !== undefined && !known.has(flow.to)) issues.push(ref(`${at}.to`));
    if (flow.from !== undefined && flow.from === flow.to) issues.push(value(at));
    // A band sent back runs between two nodes: from the lower one up to the higher.
    if (flow.back === true && (flow.from === undefined || flow.to === undefined)) issues.push(form(`${at}.back`));
    if (withValues) {
      if (flow.value === undefined) issues.push(form(`${at}.value`));
      else if (figureValue(flow.value) < 0) issues.push(value(`${at}.value`));
      if (flow.size !== undefined) issues.push(form(`${at}.size`));
    } else if (flow.size === undefined) issues.push(form(`${at}.size`));
  });
  if (!withValues && picture.unit !== undefined) issues.push(form(`${path}.unit`));
  const levels = levelsOf(picture);
  if (levels === undefined || Math.max(...levels.values()) + 1 > AMOUNTS_MAX_LEVELS) issues.push(form(`${path}.flows`));
  return issues;
}
