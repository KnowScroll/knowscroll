/**
 * The row that moved up past others between two orders of a list, if one did. Rows that came or went don't count: the
 * others only close up or make room for those.
 */
export function passed(before: readonly string[], after: readonly string[]): string | undefined {
  const was = before.filter((key) => after.includes(key));
  const now = after.filter((key) => before.includes(key));
  return now.find((key, place) => was[place] !== key);
}
