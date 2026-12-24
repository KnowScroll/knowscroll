import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';
import { workspaceSources } from '../../vitest.workspace-sources.js';

// Four Vitest projects (the load test, `load/`, has its own config, vitest.load.config.ts, and is in none of them) over the same support code (`pnpm --filter @knowscroll/integration-tests test`
// runs the first two; `--project <name>` runs one):
// - `integration`: the module and infrastructure tests, one template-derived database per file;
// - `role-evaluation` (blueprint §15): labelled synthetic contexts run through the reasoning
//   harness with the labelled fixture model, asserting harness behaviours, never content quality;
// - `simulation` (#674): synthetic readers drive the real recommendation, formation and supply
//   modules and assert product invariants. It has its own script and CI job (`test:simulation`) and
//   is left out of `test`, so the backend job does not run it twice. See simulation/README.md;
// - `simulation-gate`: checks the lab as a whole (every known failure still reproduced in some file, every worker queue
//   classified). It needs no database and runs after `simulation`.
const shared = {
  globalSetup: ['./support/global-setup.ts'],
  pool: 'forks' as const,
  testTimeout: 30_000,
  hookTimeout: 60_000,
};

// On a hosted runner these files mostly wait for PostgreSQL, so every core gets a worker; Vitest's own default leaves
// one out, which a person's machine keeps.
const moduleTests = { ...shared, ...(process.env['CI'] === 'true' ? { maxWorkers: availableParallelism() } : {}) };

export default defineConfig({
  plugins: [workspaceSources()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          ...moduleTests,
          name: 'integration',
          include: ['**/*.test.ts'],
          exclude: ['**/node_modules/**', 'release/**', 'evaluation/**', 'simulation/**', 'load/**'],
        },
      },
      {
        extends: true,
        test: { ...moduleTests, name: 'role-evaluation', include: ['evaluation/**/*.test.ts'] },
      },
      {
        extends: true,
        // A lab run drives hundreds of real encounters; its files set their own larger timeouts.
        test: {
          ...shared,
          name: 'simulation',
          globalSetup: [...shared.globalSetup, './simulation/aggregate.ts'],
          include: ['simulation/**/*.test.ts'],
          exclude: ['**/node_modules/**', 'simulation/gate/**'],
          testTimeout: 240_000,
        },
      },
      {
        extends: true,
        // Judges the lab run as a whole, on the reports its files wrote: no database, so no global setup. `test:simulation`
        // runs it after `simulation`.
        test: { name: 'simulation-gate', include: ['simulation/gate/**/*.test.ts'], pool: 'forks' },
      },
    ],
  },
});
