/**
 * The faults of a live code program (#895, D-480): what the checker can find, how it is said, and how a list of them is sent back to the
 * writer as exact lines. Pure. The kinds and the wording are the prototype's (`check-live.cjs`, `gen3.mjs` `faultsText`), plus three the
 * server adds: `timeout` (a program that does not build in 2 s or does not take a state in 250 ms), `network` (a request that left the page)
 * and `program-check` (the store-time check's reasons).
 */

export const FAULT_KINDS = [
  'error',
  'outside',
  'small',
  'text/text',
  'text/shape',
  'empty',
  'static',
  'timeout',
  'network',
  'program-check',
  'frame',
] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];

export type ColourScheme = 'light' | 'dark';

/** Where in the picture's list of states a fault was seen: a state index and how far to the next (0, 0.25, 0.5 or 0.75). */
export interface FaultPlace {
  readonly state: number;
  readonly offset: number;
}

/** One fault. `text` is what the writer is told (never a path, a stack or anything of the server). */
export interface Fault {
  readonly kind: FaultKind;
  readonly text: string;
  /** Absent for a fault of the whole program (an error at build, a timeout, a network request, the program check). */
  readonly scheme?: ColourScheme | undefined;
  readonly place?: FaultPlace | undefined;
}

/** The most lines of a repair request: the prototype's 30. Enough to fix a program; more only hides the first faults. */
export const MAX_REPAIR_LINES = 30;

/** The longest piece of a program's own text (a label, an error) kept in a fault. */
const MAX_FAULT_TEXT = 240;

export const clip = (text: string, max: number = MAX_FAULT_TEXT): string => {
  const one = text.replace(/\s+/gu, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** The place as the writer reads it: `paragraph 3` for a state a paragraph sets, `step 3` for one a control reaches, `+0.25` between. */
function whereOf(place: FaultPlace | undefined, paragraphStates: ReadonlySet<number>): string {
  if (place === undefined) return 'always';
  const name = paragraphStates.has(place.state) ? 'paragraph' : 'step';
  const between = place.offset > 0 ? ` (+${String(place.offset)})` : '';
  return `${name} ${String(place.state + 1)}${between}`;
}

/** One fault as an operator reads it: `light paragraph 3 (+0.25): small: "Label" 12 units`. */
export function faultLine(fault: Fault, paragraphStates: ReadonlySet<number>): string {
  const where = whereOf(fault.place, paragraphStates);
  return `${fault.scheme ?? 'both'} ${where}: ${fault.text}`;
}

/**
 * The lines of a repair request: the faults grouped by what they say (the same fault in light and in dark, at several places, is one line
 * with its places), each `- <fault> (<places>)`, at most {@link MAX_REPAIR_LINES}. `paragraphStates` says which states a paragraph sets.
 */
export function repairLines(faults: readonly Fault[], paragraphStates: ReadonlySet<number>): string {
  const byFault = new Map<string, Set<string>>();
  for (const fault of faults) {
    const places = byFault.get(fault.text) ?? new Set<string>();
    byFault.set(fault.text, places);
    places.add(whereOf(fault.place, paragraphStates));
  }
  return [...byFault.entries()]
    .slice(0, MAX_REPAIR_LINES)
    .map(([text, places]) => `- ${text} (${[...places].join(', ')})`)
    .join('\n');
}

/** How many faults of each kind: what a run reports for a round. */
export function countByKind(faults: readonly Fault[]): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const fault of faults) counts[fault.kind] = (counts[fault.kind] ?? 0) + 1;
  return counts;
}

/**
 * How many different faults there are, with the place and the colour scheme left out: the same text seen in light and dark and at every
 * quarter step is one. A picture of 12 states is checked at 45 places in two schemes, so one fixed text that is too small is 90 faults and
 * one fault; this is the number to read a run by.
 */
export function distinctFaults(faults: readonly Fault[]): {
  readonly total: number;
  readonly kinds: Readonly<Record<string, number>>;
} {
  const seen = new Set<string>();
  const kinds: Record<string, number> = {};
  for (const fault of faults) {
    if (seen.has(fault.text)) continue;
    seen.add(fault.text);
    kinds[fault.kind] = (kinds[fault.kind] ?? 0) + 1;
  }
  return { total: seen.size, kinds };
}

/** The store-time check's refusal as faults the writer can act on. */
export function faultsOfProgramCheck(reasons: readonly string[]): readonly Fault[] {
  return reasons.map((reason) => ({ kind: 'program-check', text: `program check: ${clip(reason)}` }));
}
