import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { workspaceSources } from '../../vitest.workspace-sources.js';

// Release tests start the deployed release trees named by KS_RELEASE_DIR against a real
// PostgreSQL server named by KS_TEST_DATABASE_URL. They run in the CI `build` job only.
// Files run side by side: each has its own database, its own processes and its own block of ports.

/**
 * The canary files read in real time for about two minutes each, and on a fresh runner Vitest only knows the
 * order of files by their size: they start first, so that the other files run beside them.
 */
class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const slow = (file: TestSpecification) => (file.moduleId.includes('/release/canary-') ? 0 : 1);
    return (await super.sort(files)).sort((first, second) => slow(first) - slow(second));
  }
}

export default defineConfig({
  plugins: [workspaceSources()],
  test: {
    include: ['release/**/*.test.ts'],
    globalSetup: ['./support/release-global-setup.ts'],
    pool: 'forks',
    maxWorkers: 4,
    sequence: { sequencer: LongestFirst },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
