import type { Ref } from 'react';

/** Hands one value to a ref of either kind. */
export function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref !== undefined && ref !== null) (ref as { current: T | null }).current = value;
}
