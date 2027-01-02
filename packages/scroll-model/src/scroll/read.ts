import type { Fault } from '../stage/check/fault.js';
import { shapeFaults } from '../stage/check/shape.js';
import { Scroll } from './document.js';

export type ScrollOutcome =
  { readonly kind: 'valid'; readonly scroll: Scroll } | { readonly kind: 'invalid'; readonly faults: readonly Fault[] };

/**
 * What a phone or a server does with a stored Scroll before it uses it: the shape only. It was checked before it was stored, and nobody
 * should count again what cannot have changed.
 */
export function readScroll(input: unknown): ScrollOutcome {
  const parsed = Scroll.safeParse(input);
  return parsed.success
    ? { kind: 'valid', scroll: parsed.data }
    : { kind: 'invalid', faults: shapeFaults(parsed.error.issues) };
}
