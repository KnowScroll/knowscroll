import { describe, expect, it } from 'vitest';
import {
  BACKFILL_GROUPS_USAGE,
  CORRECT_NAMES_USAGE,
  backfillGroupsCommand,
  correctNamesCommand,
  parseBackfillGroupsArgs,
  parseCorrectNamesArgs,
} from './geography-operator.js';

describe('geography backfill-groups arguments', () => {
  it('defaults to a real run of 100 universes', () => {
    expect(parseBackfillGroupsArgs(['geography', 'backfill-groups'])).toEqual({ dryRun: false, limit: 100 });
  });

  it('reads --dry-run and --limit in either order', () => {
    expect(parseBackfillGroupsArgs(['geography', 'backfill-groups', '--dry-run', '--limit', '5'])).toEqual({
      dryRun: true,
      limit: 5,
    });
    expect(parseBackfillGroupsArgs(['geography', 'backfill-groups', '--limit=1000', '--dry-run'])).toEqual({
      dryRun: true,
      limit: 1000,
    });
  });

  it.each([
    ['a limit of 0', ['--limit', '0']],
    ['a limit over 1000', ['--limit', '1001']],
    ['a limit that is not a number', ['--limit', 'many']],
    ['a fractional limit', ['--limit', '2.5']],
    ['an empty limit', ['--limit', '']],
    ['a negative limit', ['--limit=-1']],
    ['an unknown option', ['--universe', '0198f6a0-0000-7000-8000-000000000000']],
    ['a stray word', ['now']],
  ])('refuses %s', (_name, extra) => {
    expect(parseBackfillGroupsArgs(['geography', 'backfill-groups', ...extra])).toBeUndefined();
  });

  it('refuses another command', () => {
    expect(parseBackfillGroupsArgs(['geography', 'reconcile-coverage'])).toBeUndefined();
    expect(parseBackfillGroupsArgs(['planner', 'backfill-groups'])).toBeUndefined();
    expect(parseBackfillGroupsArgs(['backfill-groups'])).toBeUndefined();
  });

  it('prints the usage and exits 2 before reading any configuration or logging anything', async () => {
    const printed: Record<string, unknown>[] = [];
    const code = await backfillGroupsCommand(
      ['geography', 'backfill-groups', '--limit', '0'],
      (line) => void printed.push(line),
      () => {
        throw new Error('CI: a refused command must not log or touch anything');
      },
    );
    expect(code).toBe(2);
    expect(printed).toEqual([{ result: 'usage', usage: BACKFILL_GROUPS_USAGE }]);
  });
});

describe('geography correct-names arguments (D-477)', () => {
  const universe = '0198F6A0-0000-7000-8000-000000000000';

  it('defaults to a real pass over every universe, and reads --universe and --dry-run', () => {
    expect(parseCorrectNamesArgs(['geography', 'correct-names'])).toEqual({ universeId: undefined, dryRun: false });
    expect(parseCorrectNamesArgs(['geography', 'correct-names', '--dry-run', '--universe', universe])).toEqual({
      universeId: universe.toLowerCase(),
      dryRun: true,
    });
  });

  it.each([
    ['a universe that is not a UUID', ['--universe', 'me']],
    ['an empty universe', ['--universe', '']],
    ['a limit, which this command has none of', ['--limit', '5']],
    ['a stray word', ['now']],
  ])('refuses %s', (_name, extra) => {
    expect(parseCorrectNamesArgs(['geography', 'correct-names', ...extra])).toBeUndefined();
  });

  it('refuses another command', () => {
    expect(parseCorrectNamesArgs(['geography', 'reconcile-coverage'])).toBeUndefined();
    expect(parseCorrectNamesArgs(['planner', 'correct-names'])).toBeUndefined();
    expect(parseCorrectNamesArgs(['correct-names'])).toBeUndefined();
  });

  it('prints the usage and exits 2 before reading any configuration or logging anything', async () => {
    const printed: Record<string, unknown>[] = [];
    const code = await correctNamesCommand(
      ['geography', 'correct-names', '--universe', 'me'],
      (line) => void printed.push(line),
      () => {
        throw new Error('CI: a refused command must not log or touch anything');
      },
    );
    expect(code).toBe(2);
    expect(printed).toEqual([{ result: 'usage', usage: CORRECT_NAMES_USAGE }]);
  });
});
