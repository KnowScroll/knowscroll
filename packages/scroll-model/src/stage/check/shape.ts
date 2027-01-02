import type { z } from '../../zod.js';
import type { Fault } from './fault.js';

type Issue = z.core.$ZodIssue;

/** A list of choices longer than this is not repeated in a fault: whoever wrote the value has the whole list already. */
const CHOICES_SHOWN = 24;

/** A value that fits none of several shapes is judged by the one it comes nearest to: "invalid input" helps nobody. */
function nearest(issue: Extract<Issue, { code: 'invalid_union' }>): readonly Issue[] {
  const branches = issue.errors.filter((branch) => branch.length > 0);
  const named = branches.filter((branch) => !branch.some((each) => each.code === 'unrecognized_keys'));
  return [...(named.length > 0 ? named : branches)].sort((one, other) => one.length - other.length)[0] ?? [];
}

/** What a schema refused, as faults: where, what, and the choices when they are few. */
export function shapeFaults(issues: readonly Issue[], path: readonly PropertyKey[] = []): readonly Fault[] {
  return issues.flatMap((issue): readonly Fault[] => {
    const at = [...path, ...issue.path];
    if (issue.code === 'invalid_union' && issue.errors.some((branch) => branch.length > 0))
      return shapeFaults(nearest(issue), at);
    if (issue.code === 'invalid_value' && issue.values.length > 1) {
      const choices = issue.values.map(String);
      return choices.length > CHOICES_SHOWN
        ? [{ at: at.join('.'), problem: 'this name is not in the list you were given' }]
        : [{ at: at.join('.'), problem: 'this is not one of the choices', choices }];
    }
    return [{ at: at.join('.'), problem: issue.message }];
  });
}
