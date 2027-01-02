/**
 * The checks of the `static` job of checks.yml, which read the code and run none of the product:
 *
 *     node scripts/checks/static.mjs lint      typed lint, on one machine of CI
 *     node scripts/checks/static.mjs others    everything else, on another
 *     node scripts/checks/static.mjs text      what a change of text alone needs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { lintParts } from '../lint.mjs';
import { runSideBySide } from './side-by-side.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** Memory measured on GitHub's machines, rounded up. A part or package that is not here is taken to be small. */
const LINT_GIGABYTES = { 'apps/client': 4.5, 'packages/backend': 4, tests: 4, 'packages/ui, packages/client-core': 3 };
const TYPES_GIGABYTES = {
  'tests/integration': 3,
  'apps/api': 2.5,
  'packages/backend': 2.5,
  'apps/client': 2,
  'apps/worker': 2,
};

const TEXT = [
  { name: 'format', command: ['pnpm', 'format:check'] },
  {
    name: 'tests of the checks themselves',
    command: ['node', '--test', ...['plan', 'growth', 'side-by-side', 'static', 'changed'].map((name) => `scripts/checks/${name}.test.mjs`)],
  },
  { name: 'format and lint in the pre-commit hook', command: ['node', '--test', '.githooks/staged-tools.test.mjs'] },
];

const lint = () =>
  lintParts().map(({ name, folders, command }) => ({
    name: `lint: ${name}`,
    folders,
    command,
    gigabytes: LINT_GIGABYTES[name] ?? 2,
  }));

/**
 * Every package with a `typecheck` script, as `pnpm typecheck` finds them, the largest first. They read each
 * other's source and no build, so they need no order.
 */
function types() {
  const manifests = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '*/package.json'], {
    cwd: root,
    encoding: 'utf8',
  });
  const packages = manifests
    .split('\0')
    .filter((path) => path && existsSync(root + path) && JSON.parse(readFileSync(root + path, 'utf8')).scripts?.typecheck)
    .map((path) => posix.dirname(path))
    .map((path) => ({
      name: `types: ${path}`,
      command: ['pnpm', '--dir', path, 'typecheck'],
      gigabytes: TYPES_GIGABYTES[path] ?? 1,
    }));
  return [
    ...packages.sort((one, other) => other.gigabytes - one.gigabytes),
    { name: 'types: the root', command: ['pnpm', 'exec', 'tsc', '-p', 'tsconfig.json'] },
  ];
}

export function staticChecks(part) {
  switch (part) {
    case 'text':
      return TEXT;
    case 'lint':
      return lint();
    case 'others':
      return [
        ...TEXT,
        ...types(),
        { name: 'import boundaries', command: ['pnpm', 'boundaries'], gigabytes: 1.5 },
        { name: 'workspace imports are declared dependencies', command: ['pnpm', 'boundaries:manifests'] },
        { name: 'unused files, exports and dependencies', command: ['pnpm', 'knip'] },
        { name: 'migration hazards', command: ['pnpm', '--filter', '@knowscroll/migrations', 'lint:sql'] },
        { name: 'probe: forbidden imports are refused', command: ['pnpm', 'boundaries:probe'], writes: true },
        { name: 'probe: unmarked transactions are refused', command: ['pnpm', 'lint:probe'], writes: true },
        { name: 'probe: network clients are refused', command: ['pnpm', 'lint:probe:network'], writes: true },
      ];
    default:
      throw new Error(`say "lint", "others" or "text", not "${part}"`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Two gigabytes stay free for the system and for a check that grew.
  const machine = { cores: availableParallelism(), gigabytes: totalmem() / 2 ** 30 - 2 };
  const failed = await runSideBySide(staticChecks(process.argv[2]), { ...machine, cwd: root });
  if (failed.length > 0) process.exit(1);
}
