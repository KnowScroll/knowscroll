import { describe, expect, it } from 'vitest';
import { canaryWorld } from '../support/canary-world.js';

/**
 * The `--strict` run of the post-deploy canary from the deployed release trees; `canary-operator.test.ts` has the rest
 * of the command. CI fixture + real database, no provider. It also checks that its own output names no database URL.
 */
describe('the canary operator command from the built release, --strict', () => {
  const { operator, accounts, canaryEnv, outputs, databaseUrl } = canaryWorld('release_canary_strict');

  it(
    'fails a --strict run that never exercised some invariants, though it broke none',
    { timeout: 300_000 },
    async () => {
      const ran = await operator('worker', canaryEnv(), [
        'canary',
        'run',
        '--personas',
        'cold-start',
        '--speed',
        'max',
        '--wait',
        '5',
        '--strict',
      ]);
      expect(ran.code).toBe(1);
      expect(ran.result).toMatchObject({
        command: 'canary run',
        result: 'failed',
        reasonCode: 'strict_unfinished',
        strict: true,
        violations: [],
        cleanup: { kept: false, requested: 1, completed: 1 },
      });
      expect((ran.result?.['notExercised'] as string[]).length).toBeGreaterThan(0);
      expect(await accounts()).toBe(0);
      for (const output of outputs) expect(output).not.toContain(databaseUrl());
    },
  );
});
