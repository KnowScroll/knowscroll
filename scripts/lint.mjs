// Runs ESLint over the repository in parts, one Node process per part.
//
// Typed rules load a TypeScript program for every project they meet, so one process over the whole tree grows with
// the code until it no longer fits a heap. Each part lints the folders it names; the last part lints the rest
// of the tree with those folders ignored. Every file is therefore linted exactly once, with the same config, and a
// folder added later falls into the last part instead of being skipped. Every part runs even after a failure, so one
// run shows every finding; the command fails if any part fails. `pnpm lint` runs the parts one after another;
// `checks/static.mjs` takes them from `lintParts` and runs them beside the other checks.
//
// Arguments are passed to every part (for example `pnpm lint --fix`).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PARTS = [
  ['apps/client'],
  ['apps/api', 'apps/worker'],
  ['packages/backend'],
  ['packages/ui', 'packages/client-core'],
  ['packages/contracts', 'packages/design-tokens', 'packages/scene-core', 'packages/scroll-model', 'packages/scroll-stage'],
  ['tests'],
];

const HEAP = '--max-old-space-size=6144';
const root = fileURLToPath(new URL('..', import.meta.url));
const eslint = fileURLToPath(new URL('../node_modules/eslint/bin/eslint.js', import.meta.url));

/** The command of each part, to be run from the root of the repository. The last part names no folders. */
export function lintParts(passed = []) {
  const restIgnores = PARTS.flat().flatMap((folder) => ['--ignore-pattern', `${folder}/`]);
  return [
    ...PARTS.map((folders) => ({ name: folders.join(', '), folders, targets: folders })),
    { name: 'the rest of the tree', folders: [], targets: [...restIgnores, '.'] },
  ].map(({ name, folders, targets }) => ({
    name,
    folders,
    command: [process.execPath, HEAP, eslint, '--max-warnings', '0', ...passed, ...targets],
  }));
}

function runPart({ name, command: [program, ...args] }) {
  console.log(`\nlint: ${name}`);
  const result = spawnSync(program, args, { cwd: root, stdio: 'inherit' });
  if (result.error) console.error(result.error);
  return result.status === 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failed = lintParts(process.argv.slice(2)).filter((part) => !runPart(part)).length;
  if (failed > 0) {
    console.error(`\nlint: ${failed} part(s) failed`);
    process.exit(1);
  }
  console.log('\nlint: every part passed');
}
